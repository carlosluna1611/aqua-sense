import type { AppData, Reading, Scenario, SimTank, Tank, TankEvent, UsageProfile } from '../types';
import { anomalyThreshold, avgConsumptionLph, flowLpm, supplyThreshold } from './analytics';
import { capacityOf, distanceFromLiters, levelFromDistance } from './physics';
import { uid } from './format';

/* ------------------------------------------------------------------ */
/* Perfiles de consumo horario (factor sobre el promedio, media ≈ 1)   */
/* ------------------------------------------------------------------ */
export const PROFILES: Record<UsageProfile, number[]> = {
  hogar: [0.25, 0.2, 0.2, 0.2, 0.3, 0.8, 1.9, 2.2, 1.7, 1.1, 0.9, 1.0, 1.2, 1.1, 0.9, 0.8, 0.9, 1.2, 1.6, 1.8, 1.5, 1.1, 0.7, 0.4],
  comercio: [0.3, 0.3, 0.6, 2.2, 2.6, 2.4, 2.0, 1.6, 1.2, 1.0, 0.9, 1.0, 1.1, 0.9, 0.8, 0.8, 0.9, 1.0, 0.9, 0.6, 0.4, 0.3, 0.3, 0.3],
  condominio: [0.4, 0.3, 0.3, 0.3, 0.5, 1.0, 1.6, 1.8, 1.5, 1.1, 1.0, 1.0, 1.1, 1.0, 0.9, 0.9, 1.0, 1.2, 1.5, 1.6, 1.4, 1.1, 0.8, 0.6],
};

export function newSim(tank: Tank, profile: UsageProfile, pct = 62, now = Date.now()): SimTank {
  const cap = capacityOf(tank.geometry);
  return {
    levelL: (cap * pct) / 100,
    scenario: 'normal',
    profile,
    baseLph: cap * 0.03,
    inflowLpm: Math.min(30, Math.max(8, cap * 0.014)),
    lastEmit: now - 3600_000,
    det: { critical: false, full: false, leak: false, supplyActive: false },
  };
}

export type Alert = { tankId: string; kind: 'critical' | 'leak' | 'full' | 'supply' | 'offline' | 'reconnect' | 'pump'; title: string; detail: string };

export interface Draft extends AppData {}

/** Copia superficial para mutar con seguridad dentro de un tick/acción. */
export function draftOf(d: AppData): Draft {
  return {
    ...d,
    tanks: d.tanks.map((t) => ({ ...t, device: { ...t.device, pump: { ...t.device.pump } } })),
    sim: Object.fromEntries(Object.entries(d.sim).map(([k, s]) => [k, { ...s, det: { ...s.det } }])),
    readings: { ...d.readings },
    events: d.events,
  };
}

function pushEvent(dr: Draft, e: Omit<TankEvent, 'id'>): TankEvent {
  const ev = { ...e, id: uid() };
  dr.events = [...dr.events, ev];
  if (dr.events.length > 600) dr.events = dr.events.slice(-600);
  return ev;
}
function patchEvent(dr: Draft, id: string, patch: Partial<TankEvent>) {
  const i = dr.events.findIndex((e) => e.id === id);
  if (i >= 0) {
    const copy = dr.events.slice();
    copy[i] = { ...copy[i], ...patch };
    dr.events = copy;
  }
}

/* ------------------------------------------------------------------ */
/* Física                                                              */
/* ------------------------------------------------------------------ */
const CRIT_DRAIN_FACTOR = 0.035; // L/min por litro de capacidad en "Nivel Crítico"
const LEAK_FACTOR = 0.0038;      // fuga ≈ 3.8 L/min por cada 1,000 L

export function stepPhysics(dr: Draft, tank: Tank, sim: SimTank, dtSec: number, simNow: number, rand = Math.random): Alert[] {
  const alerts: Alert[] = [];
  const cap = capacityOf(tank.geometry);
  const pump = tank.device.pump;
  const pct = (sim.levelL / cap) * 100;

  // Protección automática de la bomba hidroneumática
  if (pump.mode === 'auto') {
    if (pump.on && pct <= tank.thresholds.critical) {
      pump.on = false; sim.pumpAutoOff = true;
      pushEvent(dr, { tankId: tank.id, t: simNow, type: 'pump', title: 'Bomba apagada por protección', detail: `Nivel ${pct.toFixed(0)}% ≤ ${tank.thresholds.critical}%: se cortó el relé para evitar trabajo en seco.` });
      alerts.push({ tankId: tank.id, kind: 'pump', title: 'Bomba protegida', detail: `${tank.name}: relé abierto por nivel bajo.` });
    } else if (!pump.on && sim.pumpAutoOff && pct >= tank.thresholds.critical + 5) {
      pump.on = true; sim.pumpAutoOff = false;
      pushEvent(dr, { tankId: tank.id, t: simNow, type: 'pump', title: 'Bomba reactivada', detail: `El nivel se recuperó a ${pct.toFixed(0)}%. Relé cerrado automáticamente.` });
    }
  }

  if (sim.scenario === 'hold') return alerts;

  const hour = new Date(simNow).getHours();
  const factor = PROFILES[sim.profile][hour] * (0.8 + rand() * 0.4);
  let lpm = 0;
  if (pump.on) lpm -= (sim.baseLph * factor) / 60;
  if (sim.scenario === 'supply') lpm += sim.inflowLpm * (0.92 + rand() * 0.16);
  if (sim.scenario === 'leak') lpm -= cap * LEAK_FACTOR;
  if (sim.scenario === 'critical' && pump.on) lpm -= cap * CRIT_DRAIN_FACTOR;

  sim.levelL = Math.min(cap, Math.max(0, sim.levelL + (lpm * dtSec) / 60));
  const after = (sim.levelL / cap) * 100;

  // Flotador cierra al llenarse; el escenario crítico termina al cruzar el umbral.
  if (sim.scenario === 'supply' && after >= 98.5) sim.scenario = 'normal';
  if (sim.scenario === 'critical' && (after <= tank.thresholds.critical - 1.5 || !pump.on)) sim.scenario = 'normal';
  return alerts;
}

/* ------------------------------------------------------------------ */
/* Emisión de lecturas y buffer flash                                  */
/* ------------------------------------------------------------------ */
export function sensorReading(tank: Tank, sim: SimTank, t: number, rand = Math.random): Reading {
  const d = distanceFromLiters(tank.geometry, sim.levelL) + (rand() - 0.5) * 0.3; // ruido residual tras filtro de mediana
  return [Math.round(t), Math.round(d * 10) / 10];
}

export function appendReading(dr: Draft, tank: Tank, r: Reading) {
  const arr = dr.readings[tank.id] ?? [];
  let next: Reading[];
  if (!arr.length || arr[arr.length - 1][0] <= r[0]) next = [...arr, r];
  else next = [...arr, r].sort((a, b) => a[0] - b[0]);
  if (next.length % 250 === 0) next = compact(next, r[0]);
  dr.readings[tank.id] = next;
}

/** Retención: última hora completa, 1–24 h a 1/min, >24 h a 1 cada 10 min, máx. 31 días. */
export function compact(rs: Reading[], now: number): Reading[] {
  const out: Reading[] = [];
  let lastKey = '';
  for (const r of rs) {
    const age = now - r[0];
    if (age > 31 * 86400_000) continue;
    if (age <= 3600_000) { out.push(r); continue; }
    const res = age > 86400_000 ? 600_000 : 60_000;
    const key = `${res}:${Math.floor(r[0] / res)}`;
    if (key !== lastKey) { out.push(r); lastKey = key; }
  }
  return out;
}

/** Emite una lectura: si el nodo está sin Wi-Fi la guarda en el buffer flash. */
export function emit(dr: Draft, tank: Tank, sim: SimTank, simNow: number, rand = Math.random): Alert[] {
  const r = sensorReading(tank, sim, simNow, rand);
  sim.lastEmit = simNow;
  if (!tank.device.online) {
    tank.device.buffer = [...tank.device.buffer, r].slice(-500);
    return [];
  }
  tank.device.lastSeen = simNow;
  tank.device.rssi = Math.round(Math.max(-88, Math.min(-42, tank.device.rssi + (rand() - 0.5) * 4)));
  appendReading(dr, tank, r);
  return detect(dr, tank, sim, simNow);
}

export function flushBuffer(dr: Draft, tank: Tank, sim: SimTank, simNow: number): number {
  const buf = tank.device.buffer;
  if (!buf.length) return 0;
  for (const r of buf) appendReading(dr, tank, r);
  tank.device.buffer = [];
  tank.device.lastSeen = simNow;
  pushEvent(dr, { tankId: tank.id, t: simNow, type: 'reconnect', title: 'Reconexión Wi-Fi y sincronización de buffer', detail: `Se sincronizaron ${buf.length} lecturas guardadas en la memoria flash del ESP32.` });
  detect(dr, tank, sim, simNow);
  return buf.length;
}

/* ------------------------------------------------------------------ */
/* Detector de eventos (funciona igual con hardware real o simulado)   */
/* ------------------------------------------------------------------ */
export function detect(dr: Draft, tank: Tank, sim: SimTank, _simNow: number): Alert[] {
  const alerts: Alert[] = [];
  const rs = dr.readings[tank.id] ?? [];
  const last = rs[rs.length - 1];
  if (!last) return alerts;
  const g = tank.geometry;
  const cap = capacityOf(g);
  const lv = levelFromDistance(g, last[1]);
  const flow = flowLpm(rs, g);
  const det = sim.det;
  const t = last[0];

  // Crítico
  if (lv.pct <= tank.thresholds.critical && !det.critical) {
    det.critical = true;
    pushEvent(dr, { tankId: tank.id, t, type: 'critical', title: 'Nivel crítico alcanzado', detail: `${lv.pct.toFixed(0)}% (${Math.round(lv.liters)} L). Proteja la bomba hidroneumática.` });
    alerts.push({ tankId: tank.id, kind: 'critical', title: `NIVEL CRÍTICO · ${tank.name}`, detail: `Quedan ${Math.round(lv.liters)} L (${lv.pct.toFixed(0)}%). Apague o proteja la bomba hidroneumática.` });
  } else if (det.critical && lv.pct > tank.thresholds.critical + 3) det.critical = false;

  // Lleno
  if (lv.pct >= tank.thresholds.full && !det.full) {
    det.full = true;
    pushEvent(dr, { tankId: tank.id, t, type: 'full', title: 'Tanque lleno', detail: `Se alcanzó ${lv.pct.toFixed(0)}% (${Math.round(lv.liters)} L).` });
    alerts.push({ tankId: tank.id, kind: 'full', title: `${tank.name} lleno`, detail: `${lv.pct.toFixed(0)}% de su capacidad.` });
  } else if (det.full && lv.pct < tank.thresholds.full - 5) det.full = false;

  // Suministro (subida sostenida)
  const supTh = supplyThreshold(cap);
  if (flow !== null && flow >= supTh && !det.supplyActive) {
    det.supplyActive = true;
    det.supplyStartL = Math.max(0, lv.liters - flow * 6);
    const ev = pushEvent(dr, { tankId: tank.id, t, type: 'supply', title: '¡Llegó el agua! Suministro detectado', detail: `Entrando ≈ ${flow.toFixed(1)} L/min desde la red.`, liters: 0 });
    det.supplyEventId = ev.id;
    alerts.push({ tankId: tank.id, kind: 'supply', title: '¡Llegó el agua!', detail: `${tank.name}: entrando ${flow.toFixed(1)} L/min.` });
  } else if (det.supplyActive) {
    const gained = Math.max(0, lv.liters - (det.supplyStartL ?? lv.liters));
    if (flow !== null && flow < supTh * 0.4) {
      det.supplyActive = false;
      if (det.supplyEventId) patchEvent(dr, det.supplyEventId, { title: `Suministro registrado: +${Math.round(gained)} L`, detail: `El tanque subió hasta ${lv.pct.toFixed(0)}%. Suministro finalizado.`, liters: gained });
      det.supplyEventId = undefined;
    } else if (det.supplyEventId) patchEvent(dr, det.supplyEventId, { liters: gained, detail: `En curso · ≈ ${(flow ?? 0).toFixed(1)} L/min · +${Math.round(gained)} L hasta ahora.` });
  }

  // Descenso anormal (fuga o alto uso) sostenido ≥ 8 min
  const avg = avgConsumptionLph(rs, g, t, 48);
  const anTh = anomalyThreshold(avg, cap);
  if (flow !== null && flow <= -anTh) {
    if (!det.leakSince) det.leakSince = t;
    if (!det.leak && t - det.leakSince >= 8 * 60_000) {
      det.leak = true;
      pushEvent(dr, { tankId: tank.id, t, type: 'leak', title: 'Descenso anormal detectado', detail: `Bajando ${Math.abs(flow).toFixed(1)} L/min (≈${(Math.abs(flow) / ((avg ?? 1) / 60)).toFixed(1)}× lo habitual). Revise posibles fugas.` });
      alerts.push({ tankId: tank.id, kind: 'leak', title: 'Posible fuga o alto consumo', detail: `${tank.name}: bajando ${Math.abs(flow).toFixed(1)} L/min.` });
    }
  } else if (flow !== null && flow > -anTh * 0.5) {
    det.leakSince = undefined;
    det.leak = false;
  }
  return alerts;
}

/* ------------------------------------------------------------------ */
/* Tick global del Modo Simulación                                     */
/* ------------------------------------------------------------------ */
export function tick(prev: AppData, realNow: number, realDtMs: number): { next: AppData; alerts: Alert[] } {
  if (!prev.settings.simEnabled || !prev.sessionUserId) return { next: prev, alerts: [] };
  const dr = draftOf(prev);
  const speed = prev.settings.simSpeed;
  dr.clockOffset = prev.clockOffset + realDtMs * (speed - 1);
  const simNow = realNow + dr.clockOffset;
  const alerts: Alert[] = [];

  for (const tank of dr.tanks) {
    if (tank.userId !== prev.sessionUserId) continue;
    const sim = dr.sim[tank.id];
    if (!sim) continue;
    const dev = tank.device;
    const wifiDown = !!sim.wifiDownUntil && realNow < sim.wifiDownUntil;
    const rebooting = !!dev.rebootingUntil && realNow < dev.rebootingUntil;
    const online = !wifiDown && !rebooting;

    if (!dev.online && online) {
      dev.online = true;
      if (dev.rebootingUntil) {
        dev.rebootingUntil = undefined;
        dr.events = [...dr.events, { id: uid(), tankId: tank.id, t: simNow, type: 'config', title: 'Nodo reiniciado', detail: `${dev.code} volvió a línea con firmware ${dev.firmware}.` }];
      }
      const n = flushBuffer(dr, tank, sim, simNow);
      if (n) alerts.push({ tankId: tank.id, kind: 'reconnect', title: 'Wi-Fi recuperado', detail: `${tank.name}: ${n} lecturas sincronizadas desde el buffer.` });
    } else if (dev.online && !online) {
      dev.online = false;
      if (wifiDown) {
        dr.events = [...dr.events, { id: uid(), tankId: tank.id, t: simNow, type: 'offline', title: 'Nodo sin conexión Wi-Fi', detail: 'El ESP32 guarda las lecturas en su memoria flash hasta recuperar la red.' }];
        alerts.push({ tankId: tank.id, kind: 'offline', title: 'Wi-Fi caído', detail: `${tank.name}: guardando lecturas en el buffer.` });
      }
    }
    if (sim.wifiDownUntil && !wifiDown) sim.wifiDownUntil = undefined;

    let remaining = (realDtMs * speed) / 1000;
    let t = simNow - remaining * 1000;
    while (remaining > 0) {
      const s = Math.min(60, remaining);
      t += s * 1000;
      alerts.push(...stepPhysics(dr, tank, sim, s, t));
      remaining -= s;
    }
    if (!rebooting && simNow - sim.lastEmit >= dev.intervalSec * 1000) alerts.push(...emit(dr, tank, sim, simNow));
  }
  return { next: dr, alerts };
}

/* ------------------------------------------------------------------ */
/* Generador de historial demo (30 días) reutilizando el mismo motor   */
/* ------------------------------------------------------------------ */
export function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface HistoryPlan {
  startPct: number;
  supplies: number[];                 // instantes de llegada de agua
  leaks?: [number, number][];         // ventanas de fuga
  outages?: number[];                 // caídas de Wi-Fi (sólo evento)
}

export function generateHistory(dr: Draft, tank: Tank, sim: SimTank, plan: HistoryPlan, from: number, to: number, seed: number) {
  const rand = mulberry32(seed);
  sim.levelL = (capacityOf(tank.geometry) * plan.startPct) / 100;
  const supplies = [...plan.supplies].sort((a, b) => a - b);
  const leaks = plan.leaks ?? [];
  const outages = [...(plan.outages ?? [])].sort((a, b) => a - b);
  let si = 0, oi = 0;
  const STEP = 60;
  for (let t = from; t <= to; t += STEP * 1000) {
    while (si < supplies.length && supplies[si] <= t) { sim.scenario = 'supply'; si++; }
    const inLeak = leaks.some(([a, b]) => t >= a && t <= b);
    if (inLeak && sim.scenario === 'normal') sim.scenario = 'leak';
    if (!inLeak && sim.scenario === 'leak') sim.scenario = 'normal';
    stepPhysics(dr, tank, sim, STEP, t, rand);
    while (oi < outages.length && outages[oi] <= t) {
      dr.events = [...dr.events, { id: uid(), tankId: tank.id, t, type: 'reconnect', title: 'Reconexión Wi-Fi y sincronización de buffer', detail: `Se sincronizaron ${Math.round(8 + rand() * 30)} lecturas guardadas en la memoria flash del ESP32.` }];
      oi++;
    }
    const res = to - t > 86400_000 ? 600_000 : to - t > 3600_000 ? 120_000 : 60_000;
    if (t - sim.lastEmit >= res) {
      sim.lastEmit = t;
      appendReading(dr, tank, sensorReading(tank, sim, t, rand));
      detect(dr, tank, sim, t);
    }
  }
  tank.device.lastSeen = to;
  sim.scenario = 'normal';
  sim.lastEmit = to;
}

export const SCENARIO_LABEL: Record<Scenario, string> = {
  normal: 'Consumo normal',
  supply: 'Llegada de agua',
  leak: 'Posible fuga',
  critical: 'Descenso a nivel crítico',
  hold: 'Control manual (slider)',
};
