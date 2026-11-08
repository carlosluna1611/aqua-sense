import type { Tank } from '../types';
import { capacityOf } from './physics';

/* ====================================================================== */
/* Script SQL completo para Supabase                                       */
/* ====================================================================== */
export const SQL_SCHEMA = `-- =====================================================================
-- AquaSense · Esquema de base de datos para Supabase (PostgreSQL 15+)
-- Ejecutar completo en: Supabase → SQL Editor → New query → Run
-- Tablas: users, tanks, devices, measurements, events, alerts
-- =====================================================================
create extension if not exists pgcrypto;

-- ---------- Tipos ----------
do $$ begin
  create type account_type  as enum ('hogar', 'comercio', 'condominio');
  create type tank_shape    as enum ('cilindrico', 'rectangular');
  create type config_method as enum ('catalogo', 'hibrido', 'dimensiones');
  create type event_type    as enum ('supply', 'critical', 'leak', 'reconnect', 'full', 'pump', 'test', 'config', 'offline');
  create type alert_channel as enum ('push', 'email', 'telegram');
exception when duplicate_object then null; end $$;

-- ---------- 1. Usuarios (perfil vinculado a auth.users) ----------
create table if not exists public.users (
  id            uuid primary key references auth.users(id) on delete cascade,
  full_name     text not null,
  email         text not null unique,
  account_type  account_type not null default 'hogar',
  created_at    timestamptz not null default now()
);

-- ---------- 2. Tanques ----------
create table if not exists public.tanks (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users(id) on delete cascade,
  name          text not null,
  shape         tank_shape not null,
  method        config_method not null,
  capacity_l    numeric(10,2) not null check (capacity_l > 0),
  height_cm     numeric(7,2)  not null check (height_cm > 0),      -- H_util
  offset_cm     numeric(6,2)  not null default 25 check (offset_cm >= 20), -- soporte 3D / zona ciega
  radius_cm     numeric(7,2),                                     -- Método C cilíndrico
  length_cm     numeric(7,2),                                     -- Método C rectangular
  width_cm      numeric(7,2),
  catalog_id    text,                                             -- Método A
  critical_pct  smallint not null default 20 check (critical_pct between 1 and 99),
  full_pct      smallint not null default 90 check (full_pct between 1 and 100),
  created_at    timestamptz not null default now()
);
create index if not exists tanks_user_idx on public.tanks(user_id);

-- ---------- 3. Dispositivos ESP32 ----------
create table if not exists public.devices (
  code          text primary key check (code ~ '^AQS-[0-9]{3}$'),
  tank_id       uuid unique references public.tanks(id) on delete set null,
  device_key    text not null default encode(gen_random_bytes(16), 'hex'), -- secreto del nodo
  ssid          text,
  firmware      text not null default 'v1.2.0',
  rssi          smallint,
  interval_s    integer not null default 60 check (interval_s in (10, 60, 300)),
  pump_mode     text not null default 'auto' check (pump_mode in ('auto', 'manual')),
  pump_on       boolean not null default true,
  pending_cmd   text check (pending_cmd in ('ping', 'reboot', 'sync')),
  last_seen     timestamptz,
  created_at    timestamptz not null default now()
);

-- ---------- 4. Mediciones (una fila por lectura del JSN-SR04T) ----------
create table if not exists public.measurements (
  id            bigserial primary key,
  device_code   text not null references public.devices(code) on delete cascade,
  tank_id       uuid references public.tanks(id) on delete cascade,
  distance_cm   numeric(6,1) not null check (distance_cm between 0 and 600),
  h_water_cm    numeric(6,1),
  level_pct     numeric(5,1),
  liters        numeric(10,1),
  rssi          smallint,
  buffered      boolean not null default false,  -- true si vino del buffer flash
  created_at    timestamptz not null default now()
);
create index if not exists meas_device_time_idx on public.measurements(device_code, created_at desc);
create index if not exists meas_tank_time_idx   on public.measurements(tank_id, created_at desc);

-- ---------- 5. Eventos (línea de tiempo) ----------
create table if not exists public.events (
  id            bigserial primary key,
  tank_id       uuid not null references public.tanks(id) on delete cascade,
  type          event_type not null,
  title         text not null,
  detail        text,
  liters        numeric(10,1),
  created_at    timestamptz not null default now()
);
create index if not exists events_tank_time_idx on public.events(tank_id, created_at desc);

-- ---------- 6. Alertas / canales de notificación ----------
create table if not exists public.alerts (
  id            uuid primary key default gen_random_uuid(),
  tank_id       uuid not null references public.tanks(id) on delete cascade,
  user_id       uuid not null references public.users(id) on delete cascade,
  channel       alert_channel not null,
  target        text,              -- correo, chat_id de Telegram o endpoint push
  enabled       boolean not null default true,
  last_sent_at  timestamptz,
  unique (tank_id, channel)
);

-- =====================================================================
-- Cálculo de nivel en el servidor (mismas fórmulas que la app)
--   h_agua = H_util − (d − offset)          (acotado a [0, H_util])
--   %      = h_agua / H_util × 100
--   Litros = Método C: π·r²·h/1000 | L·A·h/1000 ; Métodos A/B: Capacidad × h/H
-- =====================================================================
create or replace function public.fn_compute_level()
returns trigger language plpgsql as $$
declare t public.tanks; h numeric;
begin
  select tk.* into t from public.tanks tk join public.devices d on d.tank_id = tk.id where d.code = new.device_code;
  if not found then return new; end if;
  new.tank_id := t.id;
  h := greatest(0, least(t.height_cm, t.height_cm - (new.distance_cm - t.offset_cm)));
  new.h_water_cm := round(h, 1);
  new.level_pct := round(h / t.height_cm * 100, 1);
  if t.method = 'dimensiones' and t.shape = 'cilindrico' then
    new.liters := round(pi() * t.radius_cm ^ 2 * h / 1000, 1);
  elsif t.method = 'dimensiones' then
    new.liters := round(t.length_cm * t.width_cm * h / 1000, 1);
  else
    new.liters := round(t.capacity_l * h / t.height_cm, 1);
  end if;
  return new;
end $$;

drop trigger if exists trg_compute_level on public.measurements;
create trigger trg_compute_level before insert on public.measurements
for each row execute function public.fn_compute_level();

-- Eventos automáticos: nivel crítico y tanque lleno (al cruzar el umbral)
create or replace function public.fn_level_events()
returns trigger language plpgsql as $$
declare t public.tanks; prev numeric;
begin
  if new.tank_id is null then return new; end if;
  select * into t from public.tanks where id = new.tank_id;
  select level_pct into prev from public.measurements
   where tank_id = new.tank_id and id <> new.id order by created_at desc limit 1;
  if new.level_pct <= t.critical_pct and coalesce(prev, 100) > t.critical_pct then
    insert into public.events(tank_id, type, title, detail)
    values (t.id, 'critical', 'Nivel crítico alcanzado', new.level_pct || '% (' || new.liters || ' L). Proteja la bomba.');
  elsif new.level_pct >= t.full_pct and coalesce(prev, 0) < t.full_pct then
    insert into public.events(tank_id, type, title, detail)
    values (t.id, 'full', 'Tanque lleno', new.level_pct || '% (' || new.liters || ' L).');
  end if;
  update public.devices set last_seen = now(), rssi = coalesce(new.rssi, rssi) where code = new.device_code;
  return new;
end $$;

drop trigger if exists trg_level_events on public.measurements;
create trigger trg_level_events after insert on public.measurements
for each row execute function public.fn_level_events();

-- =====================================================================
-- RPC de ingesta para el ESP32 (valida el secreto del nodo)
-- POST /rest/v1/rpc/ingest_measurement
-- {"p_code":"AQS-001","p_key":"…","p_distance":52.3,"p_rssi":-58,"p_ts":"2026-01-01T10:00:00Z","p_buffered":false}
-- Devuelve la configuración remota (intervalo, bomba, comando pendiente).
-- =====================================================================
create or replace function public.ingest_measurement(
  p_code text, p_key text, p_distance numeric, p_rssi smallint default null,
  p_ts timestamptz default now(), p_buffered boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare d public.devices; cmd text;
begin
  select * into d from public.devices where code = p_code and device_key = p_key;
  if not found then raise exception 'Dispositivo no autorizado'; end if;
  insert into public.measurements(device_code, distance_cm, rssi, buffered, created_at)
  values (p_code, p_distance, p_rssi, p_buffered, coalesce(p_ts, now()));
  cmd := d.pending_cmd;
  if cmd is not null then update public.devices set pending_cmd = null where code = p_code; end if;
  return json_build_object('interval_s', d.interval_s, 'pump_mode', d.pump_mode, 'pump_on', d.pump_on, 'cmd', cmd);
end $$;
grant execute on function public.ingest_measurement to anon, authenticated;

-- =====================================================================
-- Seguridad a nivel de fila (RLS): cada usuario ve sólo sus tanques
-- =====================================================================
alter table public.users        enable row level security;
alter table public.tanks        enable row level security;
alter table public.devices      enable row level security;
alter table public.measurements enable row level security;
alter table public.events       enable row level security;
alter table public.alerts       enable row level security;

create policy "perfil propio" on public.users for all using (id = auth.uid()) with check (id = auth.uid());
create policy "tanques propios" on public.tanks for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "dispositivos propios" on public.devices for all
  using (tank_id in (select id from public.tanks where user_id = auth.uid()));
create policy "mediciones propias" on public.measurements for select
  using (tank_id in (select id from public.tanks where user_id = auth.uid()));
create policy "eventos propios" on public.events for all
  using (tank_id in (select id from public.tanks where user_id = auth.uid()));
create policy "alertas propias" on public.alerts for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Lectura pública de demostración (OPCIONAL, sólo para la defensa académica):
-- create policy "demo lectura" on public.measurements for select to anon using (true);

-- Tiempo real para la app
alter publication supabase_realtime add table public.measurements, public.events;

-- Retención: borrar mediciones de más de 180 días (programar con pg_cron)
-- select cron.schedule('aquasense-retencion', '0 3 * * *',
--   $$delete from public.measurements where created_at < now() - interval '180 days'$$);
`;

/* ====================================================================== */
/* Firmware ESP32 + JSN-SR04T                                              */
/* ====================================================================== */
export function firmware(tank: Tank | null): string {
  const g = tank?.geometry;
  const code = tank?.device.code ?? 'AQS-001';
  const H = g?.heightCm ?? 105;
  const off = g?.offsetCm ?? 25;
  const cap = g ? Math.round(capacityOf(g)) : 1000;
  const crit = tank?.thresholds.critical ?? 20;
  return `/* =====================================================================
 * AquaSense · Firmware nodo IoT  ${code}  (v1.2.0)
 * Placa:   ESP32 DevKit V1 (Arduino IDE · "ESP32 Dev Module")
 * Sensor:  JSN-SR04T V2.0 (ultrasónico impermeable, 40 kHz, 25–450 cm)
 * Tanque:  ${tank?.name ?? 'Tanque Principal'} · ${g?.shape ?? 'cilindrico'} · ${cap} L · H útil ${H} cm · offset ${off} cm
 *
 * Conexiones (dentro de la caja IP65):
 *   JSN-SR04T VCC  -> 5V (fuente 5V/2A)        JSN-SR04T GND -> GND
 *   JSN-SR04T TRIG -> GPIO 5
 *   JSN-SR04T ECHO -> divisor 1kΩ / 2kΩ -> GPIO 18   (5 V -> 3.3 V)
 *   Relé bomba     -> GPIO 23 (Fase 2, activo en ALTO)
 *
 * Librerías (Gestor de librerías):
 *   - WiFiManager (tzapu)  ·  ArduinoJson 7.x
 *   (WiFi, HTTPClient, WiFiClientSecure, LittleFS y time.h vienen con el core ESP32)
 * ===================================================================== */
#include <WiFi.h>
#include <WiFiManager.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include <ArduinoJson.h>
#include <LittleFS.h>
#include <time.h>

// ---------- Configuración ----------
#define DEVICE_CODE   "${code}"
#define DEVICE_KEY    "PEGUE_AQUI_EL_device_key_DE_SUPABASE"
#define SUPABASE_URL  "https://SU-PROYECTO.supabase.co"
#define SUPABASE_ANON "PEGUE_AQUI_SU_ANON_KEY"
#define FW_VERSION    "v1.2.0"

const int   PIN_TRIG   = 5;
const int   PIN_ECHO   = 18;
const int   PIN_RELAY  = 23;
const float H_UTIL_CM  = ${H.toFixed(1)};   // altura útil del agua
const float OFFSET_CM  = ${off.toFixed(1)};   // soporte 3D (zona ciega)
const float CAPACITY_L = ${cap.toFixed(1)};
const float CRITICAL_PCT = ${crit.toFixed(1)};
const int   SAMPLES    = 7;       // filtro de mediana contra turbulencia
const char* BUFFER_FILE = "/buffer.jsonl";
const size_t BUFFER_MAX = 1500;   // ~25 h de lecturas a 60 s

uint32_t intervalMs = 60000;
uint32_t lastSend   = 0;
bool     pumpAuto   = true;
bool     pumpOn     = true;

// ---------- Sensor ----------
float readOnceCm() {
  digitalWrite(PIN_TRIG, LOW);  delayMicroseconds(5);
  digitalWrite(PIN_TRIG, HIGH); delayMicroseconds(20);   // el JSN-SR04T necesita >10 µs
  digitalWrite(PIN_TRIG, LOW);
  unsigned long us = pulseIn(PIN_ECHO, HIGH, 30000UL);   // timeout ≈ 5 m
  if (us == 0) return NAN;
  float cm = us * 0.0343f / 2.0f;                        // velocidad del sonido 343 m/s
  if (cm < 20.0f || cm > 450.0f) return NAN;             // zona ciega / fuera de rango
  return cm;
}

float readMedianCm() {
  float v[SAMPLES]; int n = 0;
  for (int i = 0; i < SAMPLES; i++) {
    float c = readOnceCm();
    if (!isnan(c)) v[n++] = c;
    delay(70);                                           // >60 ms entre disparos (eco residual)
  }
  if (n < 3) return NAN;
  for (int i = 1; i < n; i++) {                          // ordenamiento por inserción
    float k = v[i]; int j = i - 1;
    while (j >= 0 && v[j] > k) { v[j + 1] = v[j]; j--; }
    v[j + 1] = k;
  }
  return v[n / 2];
}

// ---------- Cálculo de volumen (mismo modelo que la app) ----------
struct Level { float h, pct, liters; };
Level computeLevel(float d) {
  float h = H_UTIL_CM - (d - OFFSET_CM);
  h = constrain(h, 0.0f, H_UTIL_CM);
  float pct = h / H_UTIL_CM * 100.0f;
  return { h, pct, CAPACITY_L * (h / H_UTIL_CM) };
}

// ---------- Tiempo (NTP) ----------
String isoNow() {
  struct tm t;
  if (!getLocalTime(&t, 50)) return "";
  char buf[25]; strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%SZ", &t);
  return String(buf);
}

// ---------- Buffer offline en flash (LittleFS) ----------
void bufferPush(float d, int rssi, const String& ts) {
  File f = LittleFS.open(BUFFER_FILE, FILE_APPEND);
  if (!f) return;
  if (f.size() > BUFFER_MAX * 64) { f.close(); return; }  // buffer lleno: se descarta lo nuevo
  f.printf("{\\"d\\":%.1f,\\"r\\":%d,\\"t\\":\\"%s\\"}\\n", d, rssi, ts.c_str());
  f.close();
  Serial.println("[BUFFER] Lectura guardada en flash");
}

// ---------- Envío HTTPS ----------
bool postReading(float d, int rssi, const String& ts, bool buffered) {
  if (WiFi.status() != WL_CONNECTED) return false;
  WiFiClientSecure client; client.setInsecure();           // para producción: setCACert(raiz)
  HTTPClient http;
  http.begin(client, String(SUPABASE_URL) + "/rest/v1/rpc/ingest_measurement");
  http.addHeader("Content-Type", "application/json");
  http.addHeader("apikey", SUPABASE_ANON);
  http.addHeader("Authorization", String("Bearer ") + SUPABASE_ANON);

  JsonDocument body;
  body["p_code"] = DEVICE_CODE;  body["p_key"] = DEVICE_KEY;
  body["p_distance"] = d;        body["p_rssi"] = rssi;
  body["p_buffered"] = buffered;
  if (ts.length()) body["p_ts"] = ts;
  String payload; serializeJson(body, payload);

  int code = http.POST(payload);
  if (code == 200) {
    JsonDocument res;
    if (!deserializeJson(res, http.getString())) {        // configuración remota
      uint32_t iv = res["interval_s"] | 60;
      intervalMs = iv * 1000UL;
      pumpAuto = String((const char*)(res["pump_mode"] | "auto")) == "auto";
      pumpOn   = res["pump_on"] | true;
      const char* cmd = res["cmd"] | "";
      if (!strcmp(cmd, "reboot")) { http.end(); delay(200); ESP.restart(); }
      if (!strcmp(cmd, "ping"))   lastSend = 0;            // medir otra vez de inmediato
    }
  }
  http.end();
  Serial.printf("[HTTP] POST %s -> %d\\n", buffered ? "(buffer)" : "", code);
  return code == 200;
}

void flushBuffer() {
  if (!LittleFS.exists(BUFFER_FILE)) return;
  File f = LittleFS.open(BUFFER_FILE, FILE_READ);
  int sent = 0, failed = 0;
  String rest = "";
  while (f.available()) {
    String line = f.readStringUntil('\\n');
    JsonDocument j;
    if (deserializeJson(j, line)) continue;
    if (failed == 0 && postReading(j["d"], j["r"], j["t"].as<String>(), true)) sent++;
    else { failed++; rest += line + "\\n"; }
  }
  f.close();
  LittleFS.remove(BUFFER_FILE);
  if (rest.length()) { File w = LittleFS.open(BUFFER_FILE, FILE_WRITE); w.print(rest); w.close(); }
  if (sent) Serial.printf("[BUFFER] %d lecturas sincronizadas\\n", sent);
}

// ---------- Bomba (relé) ----------
void applyPump(float pct) {
  static bool protectedOff = false;
  bool on = pumpOn;                                        // modo manual: orden remota
  if (pumpAuto) {
    if (pct <= CRITICAL_PCT) protectedOff = true;
    if (protectedOff && pct >= CRITICAL_PCT + 5) protectedOff = false;  // histéresis 5 %
    on = !protectedOff;
  }
  digitalWrite(PIN_RELAY, on ? HIGH : LOW);
}

// ---------- Setup / Loop ----------
void setup() {
  Serial.begin(115200);
  pinMode(PIN_TRIG, OUTPUT); pinMode(PIN_ECHO, INPUT); pinMode(PIN_RELAY, OUTPUT);
  digitalWrite(PIN_RELAY, HIGH);
  LittleFS.begin(true);

  // Aprovisionamiento: si no hay credenciales, abre la red "${code}-Setup"
  WiFiManager wm;
  wm.setConfigPortalTimeout(180);
  if (!wm.autoConnect(DEVICE_CODE "-Setup")) Serial.println("[WiFi] Sin red: trabajando offline");
  configTime(0, 0, "pool.ntp.org", "time.google.com");
  Serial.printf("[AquaSense] %s %s listo\\n", DEVICE_CODE, FW_VERSION);
}

void loop() {
  if (millis() - lastSend < intervalMs && lastSend != 0) { delay(50); return; }
  lastSend = millis();

  float d = readMedianCm();
  if (isnan(d)) { Serial.println("[SENSOR] Lectura inválida (revise eco/zona ciega)"); return; }
  Level lv = computeLevel(d);
  applyPump(lv.pct);
  Serial.printf("[SENSOR] d=%.1f cm  h=%.1f cm  %.1f%%  %.0f L\\n", d, lv.h, lv.pct, lv.liters);

  int rssi = WiFi.RSSI();
  String ts = isoNow();
  if (WiFi.status() == WL_CONNECTED) {
    flushBuffer();                                         // primero lo pendiente
    if (!postReading(d, rssi, ts, false)) bufferPush(d, rssi, ts);
  } else {
    bufferPush(d, rssi, ts);
    WiFi.reconnect();
  }
}
`;
}
