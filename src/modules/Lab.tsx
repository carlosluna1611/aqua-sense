import { useMemo, useState, type ReactNode } from 'react';
import { Check, Cloud, CloudOff, Code2, Copy, Cpu, Database, Download, FlaskConical, Monitor, Moon, RotateCcw, Sigma, SlidersHorizontal, Sun, Type } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { SectionTitle, Segmented, Switch, cx } from '../components/ui';
import { SQL_SCHEMA, firmware } from '../lib/deliverables';
import { copyText } from '../lib/platform';
import { downloadText } from '../lib/analytics';
import { DEMO_EMAIL } from '../lib/seed';

type LabTab = 'modo' | 'firmware' | 'sql' | 'formulas' | 'prefs';

export function Lab() {
  const [tab, setTab] = useState<LabTab>('modo');
  const tabs: { v: LabTab; label: string; icon: typeof Code2 }[] = [
    { v: 'modo', label: 'Simulación y hardware', icon: FlaskConical },
    { v: 'firmware', label: 'Código ESP32 (C++)', icon: Cpu },
    { v: 'sql', label: 'Base de datos (SQL)', icon: Database },
    { v: 'formulas', label: 'Fórmulas y materiales', icon: Sigma },
    { v: 'prefs', label: 'Preferencias', icon: SlidersHorizontal },
  ];
  return (
    <div className="grid gap-5">
      <SectionTitle className="rise" eyebrow="Modo defensa y entregables" title="Laboratorio" />
      <div className="scroll-x -mx-1 flex gap-2 px-1">
        {tabs.map((t) => (
          <button key={t.v} onClick={() => setTab(t.v)} className={cx('flex shrink-0 items-center gap-2 rounded-xl border px-3.5 py-2.5 font-semibold transition', tab === t.v ? 'border-ocean bg-ocean text-white' : 'border-line bg-surface text-sub hover:text-ink')}>
            <t.icon size={18} /> {t.label}
          </button>
        ))}
      </div>
      <div key={tab} className="rise">
        {tab === 'modo' && <ModePanel />}
        {tab === 'firmware' && <FirmwarePanel />}
        {tab === 'sql' && <CodeBlock title="supabase_schema.sql" lang="sql" code={SQL_SCHEMA} note="Pegue el script en Supabase → SQL Editor y ejecútelo. Crea las 6 tablas, el cálculo de nivel en el servidor, los eventos automáticos, la función de ingesta del ESP32 y la seguridad por usuario (RLS)." />}
        {tab === 'formulas' && <Formulas />}
        {tab === 'prefs' && <Prefs />}
      </div>
    </div>
  );
}

function ModePanel() {
  const { data, setSettings, setSimOpen, cloud, user, resetDemo } = useApp();
  const s = data.settings;
  const [url, setUrl] = useState(s.supabaseUrl);
  const [key, setKey] = useState(s.supabaseKey);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="card p-5 sm:p-6">
        <h3 className="font-display text-xl font-bold">Fuente de datos</h3>
        <p className="mt-1 text-sub">Cambie en vivo entre el hardware simulado y el ESP32 físico sin perder la configuración de sus tanques.</p>
        <div className="mt-5 grid gap-3">
          <button onClick={() => setSettings({ simEnabled: true })} className={cx('flex items-start gap-3 rounded-2xl border p-4 text-left transition', s.simEnabled ? 'border-warn bg-warn/10 ring-4 ring-warn/10' : 'border-line hover:border-warn/50')}>
            <FlaskConical className="mt-0.5 shrink-0 text-[rgb(180_83_9)] dark:text-warn" />
            <span><b className="block">Modo simulación (Hardware mock)</b><span className="text-sm text-sub">Un motor físico genera lecturas del JSN-SR04T con ruido real, consumo por horario, suministros y fugas. Ideal para la exposición.</span></span>
            {s.simEnabled && <Check className="ml-auto shrink-0 text-ok" />}
          </button>
          <button onClick={() => setSettings({ simEnabled: false })} className={cx('flex items-start gap-3 rounded-2xl border p-4 text-left transition', !s.simEnabled ? 'border-ok bg-ok/10 ring-4 ring-ok/10' : 'border-line hover:border-ok/50')}>
            <Cloud className="mt-0.5 shrink-0 text-ok" />
            <span><b className="block">Hardware real (Supabase)</b><span className="text-sm text-sub">La app consulta cada 15 s las mediciones que el ESP32 envía por HTTPS. Si se pierde internet, se muestra la última lectura guardada.</span></span>
            {!s.simEnabled && <Check className="ml-auto shrink-0 text-ok" />}
          </button>
        </div>
        {s.simEnabled && <button className="btn-primary mt-4 w-full" onClick={() => setSimOpen(true)}><FlaskConical size={18} /> Abrir panel del simulador</button>}
        {user?.email === DEMO_EMAIL && (
          <div className="mt-5 border-t border-line pt-4">
            {confirm ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-sub">Se regenerarán los 3 tanques y su historial.</span>
                <button className="btn-danger" onClick={() => { resetDemo(); setConfirm(false); }}>Restablecer</button>
                <button className="btn-ghost" onClick={() => setConfirm(false)}>Cancelar</button>
              </div>
            ) : (
              <button className="btn-ghost w-full" onClick={() => setConfirm(true)}><RotateCcw size={18} /> Restablecer datos de la demo</button>
            )}
          </div>
        )}
      </section>

      <section className="card p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-xl font-bold">Conexión con Supabase</h3>
          <span className={cx('chip', cloud.ok === true ? 'bg-ok/12 text-[rgb(4_120_87)] dark:text-ok' : cloud.ok === false ? 'bg-crit/12 text-crit' : 'bg-raised text-sub ring-1 ring-line')}>
            {cloud.ok === false ? <CloudOff size={13} /> : <Cloud size={13} />} {cloud.msg}
          </span>
        </div>
        <form className="mt-4 grid gap-3" onSubmit={(e) => { e.preventDefault(); setSettings({ supabaseUrl: url.trim(), supabaseKey: key.trim() }); }}>
          <label htmlFor="sb-url"><span className="label">URL del proyecto</span>
            <input id="sb-url" className="input font-mono text-sm" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://xxxx.supabase.co" />
          </label>
          <label htmlFor="sb-key"><span className="label">Clave pública (anon key)</span>
            <input id="sb-key" className="input font-mono text-sm" value={key} onChange={(e) => setKey(e.target.value)} placeholder="eyJhbGciOi…" type="password" />
          </label>
          <button className="btn-primary">Guardar conexión</button>
        </form>
        <ol className="mt-5 grid gap-2 text-sm text-sub">
          {[
            'Cree un proyecto en supabase.com y ejecute el script de la pestaña "Base de datos (SQL)".',
            'Registre su nodo: insert into devices(code) values (\'AQS-001\'); y copie su device_key.',
            'Pegue URL, anon key y device_key en el firmware y cárguelo al ESP32 con Arduino IDE.',
            'Para la defensa, active la política opcional "demo lectura" del script y apague el modo simulación.',
          ].map((t, i) => (
            <li key={i} className="flex gap-3"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ocean/12 text-xs font-bold text-ocean">{i + 1}</span><span>{t}</span></li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function FirmwarePanel() {
  const { myTanks, active } = useApp();
  const [id, setId] = useState(active?.id ?? myTanks[0]?.id);
  const tank = myTanks.find((t) => t.id === id) ?? null;
  const code = useMemo(() => firmware(tank), [tank]);
  return (
    <div className="grid gap-4">
      {myTanks.length > 1 && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-semibold text-sub">Generar para:</span>
          <Segmented size="sm" value={id ?? ''} onChange={setId} options={myTanks.map((t) => ({ value: t.id, label: `${t.device.code} · ${t.name}` }))} />
        </div>
      )}
      <CodeBlock title={`aquasense_${tank?.device.code ?? 'AQS-001'}.ino`} lang="cpp" code={code}
        note="Firmware personalizado con la geometría y el umbral de este tanque: filtro de mediana de 7 muestras, cálculo de volumen, buffer offline en LittleFS, envío HTTPS POST JSON, configuración remota (intervalo, bomba, reinicio) y aprovisionamiento Wi-Fi por portal." />
    </div>
  );
}

/* ---------------- Visor de código con resaltado ligero ---------------- */
const KW: Record<string, RegExp> = {
  cpp: /\b(?:#include|#define|const|float|int|bool|void|return|if|else|while|for|struct|static|String|uint32_t|size_t|unsigned|long|char|true|false|File|auto|break|continue)\b/,
  sql: /\b(?:create|table|if|not|exists|primary|key|references|on|delete|cascade|default|check|unique|index|alter|enable|row|level|security|policy|for|using|with|select|from|where|insert|into|values|update|set|returns?|language|as|begin|end|declare|function|trigger|before|after|each|execute|grant|to|and|or|null|type|enum|do|exception|when|then|elsif|found|is|in|replace|drop|join|order|by|desc|limit|all|extension|publication|add|coalesce|greatest|least|round|json_build_object|raise|security|definer|search_path|uuid|text|numeric|smallint|integer|boolean|timestamptz|bigserial)\b/i,
};

function highlight(code: string, lang: string): ReactNode[] {
  const re = new RegExp(String.raw`(\/\*[\s\S]*?\*\/|\/\/[^\n]*|--[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:''|[^'\n])*'|\b\d+(?:\.\d+)?\b|[A-Za-z_#][\w#]*)`, 'g');
  const out: ReactNode[] = [];
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(code))) {
    if (m.index > last) out.push(code.slice(last, m.index));
    const tok = m[0];
    let cls = '';
    if (tok.startsWith('/*') || tok.startsWith('//') || (lang === 'sql' && tok.startsWith('--'))) cls = 'text-[#6B8BA4] italic';
    else if (tok.startsWith('"') || tok.startsWith("'")) cls = 'text-[#86EFAC]';
    else if (/^\d/.test(tok)) cls = 'text-[#FCD34D]';
    else if (KW[lang].test(tok) && tok.match(KW[lang])?.[0].length === tok.length) cls = 'text-[#7DD3FC] font-semibold';
    out.push(cls ? <span key={i++} className={cls}>{tok}</span> : tok);
    last = m.index + tok.length;
  }
  out.push(code.slice(last));
  return out;
}

function CodeBlock({ title, code, lang, note }: { title: string; code: string; lang: 'cpp' | 'sql'; note: string }) {
  const [copied, setCopied] = useState(false);
  const nodes = useMemo(() => highlight(code, lang), [code, lang]);
  const lines = code.split('\n').length;
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-[#06131F] text-[#DCEAF5] shadow-xl">
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 px-4 py-3">
        <span className="flex gap-1.5"><i className="h-3 w-3 rounded-full bg-[#EF4444]" /><i className="h-3 w-3 rounded-full bg-[#F59E0B]" /><i className="h-3 w-3 rounded-full bg-[#10B981]" /></span>
        <span className="font-mono text-sm font-semibold">{title}</span>
        <span className="text-xs text-white/50">{lines} líneas</span>
        <span className="ml-auto flex gap-2">
          <button onClick={async () => { if (await copyText(code)) { setCopied(true); setTimeout(() => setCopied(false), 1800); } }} className="btn border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white hover:bg-white/10">
            {copied ? <Check size={16} className="text-[#86EFAC]" /> : <Copy size={16} />} {copied ? 'Copiado' : 'Copiar'}
          </button>
          <button onClick={() => downloadText(title, code, 'text/plain;charset=utf-8')} className="btn border border-white/15 bg-white/5 px-3 py-1.5 text-sm text-white hover:bg-white/10"><Download size={16} /> Descargar</button>
        </span>
      </div>
      <p className="border-b border-white/10 bg-white/[0.03] px-4 py-2.5 text-sm text-white/70">{note}</p>
      <div className="scroll-thin max-h-[70vh] overflow-auto">
        <pre className="code p-4"><code>{nodes}</code></pre>
      </div>
    </section>
  );
}

/* ---------------- Fórmulas y BOM ---------------- */
function Formulas() {
  const bom = [
    ['ESP32 DevKit V1', 'Wi-Fi 2.4 GHz 802.11 b/g/n, 240 MHz, flash 4 MB', 'Cerebro del nodo: mide, calcula, guarda en buffer y envía por HTTPS'],
    ['JSN-SR04T V2.0', 'Ultrasónico impermeable 40 kHz · 25–450 cm', 'Mide la distancia de la tapa a la superficie del agua sin contacto'],
    ['Soporte impreso 3D (PETG)', 'Eleva el sensor ≥ 25 cm sobre el nivel máximo', 'Saca la superficie del agua de la zona ciega del sensor'],
    ['Fuente regulada 5 V / 2 A', '110 V AC → 5 V DC', 'Alimenta ESP32 y sensor de forma estable'],
    ['Divisor resistivo 1 kΩ / 2 kΩ', 'ECHO 5 V → 3.33 V', 'Protege el GPIO del ESP32 (tolerancia 3.3 V)'],
    ['Caja estanca IP65 + prensaestopas', 'Montaje exterior del tanque', 'Protege la electrónica de humedad y salpicaduras'],
    ['Módulo relé 5 V (Fase 2)', 'Contacto 10 A / 250 V AC', 'Corta la bomba hidroneumática en nivel crítico'],
  ];
  const f = [
    ['Altura de agua', 'h_agua = H_util − (d_sensor − Offset_soporte)', 'd_sensor es lo único que mide el hardware; el offset descuenta la altura del soporte 3D.'],
    ['Porcentaje', '% = (h_agua / H_util) × 100', 'Independiente de la forma del tanque.'],
    ['Litros (Métodos A y B)', 'Litros = Capacidad × (h_agua / H_util)', 'El área transversal se despeja sola: A = V / H.'],
    ['Litros cilíndrico (Método C)', 'V = π · r² · h_agua / 1000', 'r y h en cm → litros.'],
    ['Litros rectangular (Método C)', 'V = L · A · h_agua / 1000', 'Para cisternas a medida.'],
    ['Autodetección del fondo', 'H_util = d_fondo − Offset_soporte', 'Con el tanque vacío el sensor lee la distancia al piso.'],
    ['Flujo inferido', 'Q = ΔV / Δt (regresión, 12 min)', 'Sin caudalímetro: positivo = llenando, negativo = consumo.'],
    ['Autonomía', 'Horas = Litros actuales / Consumo promedio 48 h (L/h)', 'Sólo se suman los descensos; los suministros no cuentan.'],
    ['Distancia (firmware)', 'd = t_eco × 0.0343 / 2', 'Mediana de 7 disparos separados 70 ms contra turbulencia.'],
    ['Error experimental', 'MAE = Σ|sensor − regla| / n', 'Se calcula en Dispositivo → Validación experimental.'],
  ];
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="card p-5 sm:p-6">
        <h3 className="mb-4 font-display text-xl font-bold">Modelo matemático</h3>
        <dl className="grid gap-3">
          {f.map(([k, eq, note]) => (
            <div key={k} className="rounded-2xl bg-raised p-3.5 ring-1 ring-line">
              <dt className="text-sm font-semibold text-sub">{k}</dt>
              <dd className="mt-1 font-mono text-[0.95rem] font-semibold text-ocean">{eq}</dd>
              <dd className="mt-0.5 text-sm text-mute">{note}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="card p-5 sm:p-6">
        <h3 className="mb-4 font-display text-xl font-bold">Lista de materiales (BOM) por nodo</h3>
        <ul className="grid divide-y divide-line">
          {bom.map(([n, spec, why]) => (
            <li key={n} className="py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3"><b>{n}</b><span className="font-mono text-xs text-mute">{spec}</span></div>
              <p className="text-sm text-sub">{why}</p>
            </li>
          ))}
        </ul>
        <div className="mt-4 rounded-2xl bg-warn/10 p-4 text-sm text-sub ring-1 ring-warn/30">
          <b className="text-ink">Restricción física:</b> el JSN-SR04T sólo mide una dimensión vertical. No distingue paredes cilíndricas de rectangulares; por eso la forma y la capacidad las aporta el usuario con uno de los 3 métodos de configuración.
        </div>
      </section>
    </div>
  );
}

function Prefs() {
  const { data, setSettings } = useApp();
  const s = data.settings;
  return (
    <section className="card max-w-2xl p-5 sm:p-6">
      <h3 className="font-display text-xl font-bold">Apariencia y lectura</h3>
      <div className="mt-5 grid gap-5">
        <div>
          <span className="label">Tema</span>
          <Segmented value={s.theme} onChange={(theme) => setSettings({ theme })} options={[
            { value: 'light', label: <span className="inline-flex items-center gap-1.5"><Sun size={17} /> Claro</span> },
            { value: 'dark', label: <span className="inline-flex items-center gap-1.5"><Moon size={17} /> Oscuro</span> },
            { value: 'system', label: <span className="inline-flex items-center gap-1.5"><Monitor size={17} /> Sistema</span> },
          ]} />
        </div>
        <div className="flex items-center justify-between gap-4 rounded-2xl bg-raised p-4 ring-1 ring-line">
          <label htmlFor="p-large" className="flex items-center gap-3">
            <Type className="text-ocean" />
            <span><b className="block">Texto más grande</b><span className="text-sm text-mute">Recomendado para adultos mayores o pantallas lejanas</span></span>
          </label>
          <Switch id="p-large" checked={s.largeText} onChange={(largeText) => setSettings({ largeText })} label="Texto más grande" />
        </div>
        <p className="text-sm text-mute">Todos sus datos (usuarios, tanques, lecturas y ajustes) se guardan en este dispositivo y la app funciona sin conexión. Instálela desde el menú del navegador con "Agregar a la pantalla de inicio".</p>
      </div>
    </section>
  );
}
