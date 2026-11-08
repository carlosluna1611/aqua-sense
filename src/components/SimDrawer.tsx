import { AlertTriangle, Clock, Droplets, FlaskConical, RotateCcw, ShieldAlert, Waves, WifiOff, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { useTankLive } from '../store/useTankLive';
import { Segmented, Switch, cx, STATE_TEXT } from './ui';
import { bottomDistance } from '../lib/physics';
import { fmt1, fmtInt } from '../lib/format';
import { SCENARIO_LABEL } from '../lib/engine';
import type { Scenario } from '../types';

const SCENARIOS: { v: Scenario | 'wifi'; label: string; icon: typeof Droplets; cls: string }[] = [
  { v: 'supply', label: 'Simular llegada de agua', icon: Droplets, cls: 'bg-ok text-white' },
  { v: 'normal', label: 'Simular consumo normal', icon: Waves, cls: 'bg-ocean text-white' },
  { v: 'leak', label: 'Simular posible fuga', icon: AlertTriangle, cls: 'bg-warn text-[#1f1300]' },
  { v: 'critical', label: 'Simular nivel crítico <20%', icon: ShieldAlert, cls: 'bg-crit text-white' },
  { v: 'wifi', label: 'Caída de Wi-Fi y recuperación de buffer', icon: WifiOff, cls: 'bg-[rgb(var(--idle))] text-[#0b1620]' },
];

export function SimDrawer() {
  const { simOpen, setSimOpen, active, data, setDistance, runScenario, setSettings, resetClock, now } = useApp();
  const live = useTankLive(active);
  if (!simOpen || !active || !live) return null;
  const g = active.geometry;
  const sim = data.sim[active.id];
  const d = live.level?.distanceCm ?? bottomDistance(g);
  const sp = data.settings.simSpeed;
  const offsetMin = Math.round(data.clockOffset / 60000);
  const wifiDown = !!sim?.wifiDownUntil && Date.now() < sim.wifiDownUntil;
  const wifiLeft = wifiDown ? Math.ceil((sim!.wifiDownUntil! - Date.now()) / 1000) : 0;

  return (
    <aside className="slide-up fixed inset-x-0 bottom-0 z-40 flex max-h-[58vh] flex-col rounded-t-3xl border border-line bg-surface/95 shadow-[0_-20px_50px_-20px_rgba(0,0,0,0.45)] backdrop-blur-xl xl:inset-y-0 xl:left-auto xl:right-0 xl:max-h-none xl:w-[420px] xl:rounded-none xl:border-y-0 xl:border-r-0"
      aria-label="Simulador físico">
      <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-warn/20 text-[rgb(180_83_9)] dark:text-warn"><FlaskConical size={20} /></span>
        <div className="min-w-0 flex-1">
          <div className="font-display text-lg font-bold leading-tight">Simulador físico</div>
          <div className="truncate text-sm text-mute">Modo defensa · {active.name}</div>
        </div>
        <button onClick={() => setSimOpen(false)} className="rounded-full p-2 text-mute hover:bg-raised hover:text-ink" aria-label="Cerrar simulador"><X size={22} /></button>
      </div>

      <div className="scroll-thin grid gap-5 overflow-y-auto px-5 py-4">
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-raised p-3 ring-1 ring-line">
          <label htmlFor="sim-on" className="min-w-0">
            <span className="block font-semibold">Hardware simulado (mock)</span>
            <span className="block text-xs text-mute">Apáguelo para leer del ESP32 real vía Supabase</span>
          </label>
          <Switch id="sim-on" checked={data.settings.simEnabled} onChange={(v) => { setSettings({ simEnabled: v }); if (!v) setSimOpen(false); }} label="Hardware simulado" />
        </div>

        {/* Lectura en vivo */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-raised p-2.5 ring-1 ring-line"><div className="text-xs text-mute">Nivel</div><div className={cx('tnum font-display text-2xl font-extrabold', STATE_TEXT[live.state])}>{live.level ? Math.round(live.level.pct) : '—'}%</div></div>
          <div className="rounded-xl bg-raised p-2.5 ring-1 ring-line"><div className="text-xs text-mute">Litros</div><div className="tnum font-display text-2xl font-extrabold">{live.level ? fmtInt(live.level.liters) : '—'}</div></div>
          <div className="rounded-xl bg-raised p-2.5 ring-1 ring-line"><div className="text-xs text-mute">d sensor</div><div className="tnum font-mono text-xl font-bold">{fmt1(d)}</div></div>
        </div>

        {/* Slider de distancia */}
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <label htmlFor="sim-d" className="font-semibold">Distancia del JSN-SR04T</label>
            <span className="tnum font-mono text-lg font-bold text-ocean">{fmt1(d)} cm</span>
          </div>
          <input id="sim-d" type="range" className="range w-full" min={g.offsetCm} max={bottomDistance(g)} step={0.5} value={d}
            onChange={(e) => setDistance(active.id, Number(e.target.value))}
            style={{ background: `linear-gradient(90deg, rgb(var(--line)) ${((d - g.offsetCm) / g.heightCm) * 100}%, rgb(var(--ocean-soft) / .55) ${((d - g.offsetCm) / g.heightCm) * 100}%)` }} />
          <div className="mt-1 flex justify-between text-xs text-mute">
            <span>{g.offsetCm} cm · lleno (offset)</span><span>{fmt1(bottomDistance(g))} cm · vacío (fondo)</span>
          </div>
        </div>

        {/* Escenarios */}
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <span className="font-semibold">Escenarios de 1 clic</span>
            <span className="text-xs text-mute">Ahora: {wifiDown ? `Wi-Fi caído (${wifiLeft} s)` : sim ? SCENARIO_LABEL[sim.scenario] : '—'}</span>
          </div>
          <div className="grid gap-2">
            {SCENARIOS.map((s) => {
              const on = s.v === 'wifi' ? wifiDown : sim?.scenario === s.v;
              return (
                <button key={s.v} onClick={() => runScenario(active.id, s.v)}
                  className={cx('flex items-center gap-3 rounded-xl border p-2.5 text-left font-semibold transition active:scale-[0.98]', on ? 'border-ink/40 bg-raised ring-2 ring-ink/10' : 'border-line hover:bg-raised')}>
                  <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-lg', s.cls)}><s.icon size={18} /></span>
                  <span className="flex-1">{s.label}</span>
                  {on && <span className="h-2.5 w-2.5 rounded-full bg-ok live-dot" style={{ ['--ring' as string]: '16 185 129' }} />}
                </button>
              );
            })}
          </div>
          {active.device.buffer.length > 0 && <p className="mt-2 rounded-xl bg-warn/12 px-3 py-2 text-sm font-semibold text-[rgb(146_64_14)] dark:text-warn">{active.device.buffer.length} lecturas guardadas en flash esperando conexión…</p>}
        </div>

        {/* Reloj */}
        <div className="rounded-2xl bg-raised p-3.5 ring-1 ring-line">
          <div className="mb-2 flex items-center gap-2 font-semibold"><Clock size={17} /> Velocidad del reloj simulado</div>
          <Segmented className="w-full" size="sm" value={sp} onChange={(v) => setSettings({ simSpeed: v })} options={[
            { value: 1, label: '×1' }, { value: 10, label: '×10' }, { value: 60, label: '×60' }, { value: 300, label: '×300' },
          ]} />
          <p className="mt-2 text-xs text-mute">
            ×60 = 1 hora por minuto: ideal para mostrar un llenado completo durante la exposición.
          </p>
          <div className="tnum mt-2 flex items-center justify-between gap-2 text-sm">
            <span className="text-sub">Reloj: <b className="font-mono">{new Date(now).toLocaleString('es-MX', { weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</b>{offsetMin > 0 && <span className="text-mute"> (+{offsetMin >= 60 ? `${Math.floor(offsetMin / 60)} h ${offsetMin % 60} min` : `${offsetMin} min`})</span>}</span>
            {data.clockOffset > 0 && <button onClick={resetClock} className="btn-ghost px-2.5 py-1 text-xs"><RotateCcw size={13} /> Hora real</button>}
          </div>
        </div>
      </div>
    </aside>
  );
}
