import { useEffect, useState } from 'react';
import { Activity, CircuitBoard, Crosshair, Loader2, Plus, Power, Radio, RefreshCw, RotateCcw, Save, ShieldCheck, Trash2, Wifi } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { useTankLive } from '../store/useTankLive';
import { SectionTitle, Segmented, SignalBars, cx } from '../components/ui';
import { GeometryForm } from '../components/GeometryForm';
import type { Geometry, Tank, ValidationRow } from '../types';
import { capacityOf, geometryIssues } from '../lib/physics';
import { fmt1, fmtAgo, uid } from '../lib/format';

export function Device() {
  const { active } = useApp();
  return active ? <DeviceView tank={active} key={active.id} /> : null;
}

function DeviceView({ tank }: { tank: Tank }) {
  return (
    <div className="grid gap-5">
      <SectionTitle className="rise" eyebrow={`Nodo ${tank.device.code} · ${tank.name}`} title="Dispositivo, control remoto y calibración" />
      <div className="grid gap-5 xl:grid-cols-12">
        <div className="grid content-start gap-5 xl:col-span-7">
          <TechStatus tank={tank} />
          <Calibration tank={tank} />
        </div>
        <div className="grid content-start gap-5 xl:col-span-5">
          <RemoteControl tank={tank} />
          <PumpPanel tank={tank} />
        </div>
      </div>
      <Validation tank={tank} />
    </div>
  );
}

/* ---------------- Estado técnico ---------------- */
function TechStatus({ tank }: { tank: Tank }) {
  const live = useTankLive(tank)!;
  const d = tank.device;
  const lv = live.level;
  const rows: [string, React.ReactNode][] = [
    ['Código del nodo', <span className="font-mono font-bold">{d.code}</span>],
    ['Red Wi-Fi (SSID)', <span className="font-mono">{d.ssid}</span>],
    ['Señal RSSI', <span className="flex items-center gap-2 font-mono">{d.rssi} dBm <SignalBars rssi={d.rssi} online={live.online} /></span>],
    ['Firmware', <span className="font-mono">{d.firmware}</span>],
    ['distance_cm (JSN-SR04T)', <span key={lv?.distanceCm} className="pop inline-block font-mono font-bold text-ocean">{lv ? fmt1(lv.distanceCm) : '—'} cm</span>],
    ['Altura de agua calculada', <span className="font-mono">{lv ? fmt1(lv.hWaterCm) : '—'} cm</span>],
    ['Divisor lógico ECHO', <span className="font-mono text-[rgb(4_120_87)] dark:text-ok">{d.dividerV.toFixed(2)} V OK</span>],
    ['Buffer offline (flash)', <span className={cx('font-mono', d.buffer.length ? 'font-bold text-warn' : '')}>{d.buffer.length} lecturas en cola</span>],
    ['Intervalo de muestreo', <span className="font-mono">{d.intervalSec >= 60 ? `${d.intervalSec / 60} min` : `${d.intervalSec} s`}</span>],
    ['Último reporte', <span>{fmtAgo(live.lastSeenAgo)}</span>],
  ];
  return (
    <section className="rise rise-1 card overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-line p-4 sm:px-6">
        <h3 className="flex items-center gap-2 font-display text-xl font-bold"><CircuitBoard className="text-ocean" /> Estado técnico del hardware</h3>
        <span className={cx('chip', live.online ? 'bg-ok/12 text-[rgb(4_120_87)] dark:text-ok' : 'bg-idle/20 text-sub')}>
          <span className={cx('h-2 w-2 rounded-full', live.online ? 'bg-ok live-dot' : 'bg-idle')} style={{ ['--ring' as string]: '16 185 129' }} />
          {d.rebootingUntil ? 'Reiniciando…' : live.online ? 'En línea' : 'Sin conexión'}
        </span>
      </div>
      <div className="grid gap-0 md:grid-cols-[1fr_250px]">
        <dl className="grid divide-y divide-line px-4 sm:px-6">
          {rows.map(([k, v]) => (
            <div key={k} className="tnum flex items-center justify-between gap-4 py-2.5">
              <dt className="text-sub">{k}</dt>
              <dd className="text-right">{v}</dd>
            </div>
          ))}
        </dl>
        <Schematic />
      </div>
    </section>
  );
}

/** Diagrama: JSN-SR04T → divisor 1 kΩ / 2 kΩ → GPIO del ESP32. */
function Schematic() {
  const t = { fontSize: 10, fontFamily: 'JetBrains Mono, monospace', style: { fill: 'rgb(var(--sub))' } };
  const s = { style: { stroke: 'rgb(var(--sub))' }, strokeWidth: 1.6, fill: 'none' };
  return (
    <div className="border-t border-line bg-raised/60 p-4 md:border-l md:border-t-0">
      <div className="eyebrow mb-2">Acondicionamiento de señal</div>
      <svg viewBox="0 0 220 256" className="w-full" role="img" aria-label="Diagrama del divisor de tensión entre el sensor y el ESP32">
        {/* Sensor */}
        <rect x="8" y="8" width="96" height="52" rx="8" style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--line))' }} strokeWidth="1.5" />
        <text x="56" y="30" textAnchor="middle" fontWeight="700" fontSize="11" style={{ fill: 'rgb(var(--ink))' }}>JSN-SR04T</text>
        <text x="56" y="46" textAnchor="middle" {...t}>5 V · 40 kHz</text>
        {/* TRIG directo (3.3 V basta para disparar) */}
        <path d="M104 22 H200 V198" {...s} />
        <text x="196" y="112" textAnchor="end" {...t}>TRIG</text>
        {/* ECHO -> R1 -> nodo -> R2 -> GND */}
        <path d="M104 46 H120 V68" {...s} />
        <text x="130" y="60" {...t}>ECHO 5 V</text>
        <rect x="112" y="68" width="16" height="34" rx="3" style={{ fill: 'rgb(var(--warn) / .25)', stroke: 'rgb(var(--warn))' }} strokeWidth="1.5" />
        <text x="104" y="89" textAnchor="end" {...t}>1 kΩ</text>
        <path d="M120 102 V140" {...s} />
        <circle cx="120" cy="122" r="3.2" style={{ fill: 'rgb(var(--ok))' }} />
        <path d="M120 122 H160 V198" {...s} style={{ stroke: 'rgb(var(--ok))' }} />
        <text x="131" y="115" fontWeight="700" fontSize="10" style={{ fill: 'rgb(var(--ok))' }}>3.3 V</text>
        <rect x="112" y="140" width="16" height="34" rx="3" style={{ fill: 'rgb(var(--ocean) / .2)', stroke: 'rgb(var(--ocean))' }} strokeWidth="1.5" />
        <text x="104" y="161" textAnchor="end" {...t}>2 kΩ</text>
        <path d="M120 174 V190 M110 190 H130 M113.5 195 H126.5 M117 200 H123" {...s} />
        <text x="104" y="198" textAnchor="end" {...t}>GND</text>
        {/* ESP32 */}
        <rect x="136" y="198" width="78" height="52" rx="8" style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--line))' }} strokeWidth="1.5" />
        <text x="175" y="218" textAnchor="middle" fontWeight="700" fontSize="11" style={{ fill: 'rgb(var(--ink))' }}>ESP32</text>
        <text x="175" y="234" textAnchor="middle" {...t}>GPIO 18 · 5</text>
      </svg>
      <p className="text-xs text-mute">V<sub>out</sub> = 5 V × 2k / (1k + 2k) = 3.33 V. Protege la entrada de 3.3 V del ESP32. Todo dentro de la caja IP65.</p>
    </div>
  );
}

/* ---------------- Control remoto ---------------- */
function RemoteControl({ tank }: { tank: Tank }) {
  const { ping, setIntervalSec, syncBuffer, reboot, pingAt } = useApp();
  const [confirm, setConfirm] = useState(false);
  const [pinging, setPinging] = useState(false);
  const d = tank.device;
  useEffect(() => {
    if (!pingAt[tank.id]) return;
    setPinging(true);
    const h = setTimeout(() => setPinging(false), 1500);
    return () => clearTimeout(h);
  }, [pingAt, tank.id]);
  const rebooting = !!d.rebootingUntil;

  return (
    <section className="rise rise-2 card p-4 sm:p-6">
      <h3 className="mb-4 flex items-center gap-2 font-display text-xl font-bold"><Wifi className="text-ocean" /> Control a distancia (Wi-Fi)</h3>
      <button onClick={() => ping(tank.id)} disabled={rebooting}
        className="group relative flex w-full items-center gap-4 overflow-hidden rounded-2xl bg-ink p-4 text-left text-bg transition active:scale-[0.99]">
        <span className="relative grid h-14 w-14 shrink-0 place-items-center">
          {pinging && <><span className="absolute inset-0 animate-ping rounded-full bg-ocean-soft/50" /><span className="absolute inset-2 animate-ping rounded-full bg-ocean-soft/40 [animation-delay:.3s]" /></>}
          <span className="relative grid h-14 w-14 place-items-center rounded-full bg-ocean text-white"><Radio size={26} /></span>
        </span>
        <span>
          <span className="block font-display text-lg font-bold">Forzar medición inmediata</span>
          <span className="block text-sm opacity-70">Envía un ping al ESP32 y espera su lectura</span>
        </span>
      </button>

      <div className="mt-5">
        <span className="label">Intervalo de muestreo remoto</span>
        <Segmented className="w-full" value={d.intervalSec} onChange={(v) => setIntervalSec(tank.id, v)} options={[
          { value: 10, label: <span className="flex flex-col leading-tight"><span>10 s</span><span className="text-[0.7rem] font-medium opacity-70">Demo en vivo</span></span> },
          { value: 60, label: <span className="flex flex-col leading-tight"><span>60 s</span><span className="text-[0.7rem] font-medium opacity-70">Normal</span></span> },
          { value: 300, label: <span className="flex flex-col leading-tight"><span>5 min</span><span className="text-[0.7rem] font-medium opacity-70">Ahorro</span></span> },
        ]} />
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <button className="btn-ghost py-3" onClick={() => syncBuffer(tank.id)} disabled={rebooting}>
          <RefreshCw size={18} /> Sincronizar buffer {d.buffer.length > 0 && <span className="chip bg-warn text-[#1f1300]">{d.buffer.length}</span>}
        </button>
        {confirm ? (
          <button className="btn-danger py-3" onClick={() => { reboot(tank.id); setConfirm(false); }}>¿Confirmar reinicio?</button>
        ) : (
          <button className="btn-ghost py-3" onClick={() => { setConfirm(true); setTimeout(() => setConfirm(false), 4000); }} disabled={rebooting}>
            {rebooting ? <Loader2 size={18} className="spin" /> : <RotateCcw size={18} />} {rebooting ? 'Reiniciando…' : 'Reiniciar nodo'}
          </button>
        )}
      </div>
    </section>
  );
}

/* ---------------- Bomba hidroneumática ---------------- */
function PumpPanel({ tank }: { tank: Tank }) {
  const { setPump, data } = useApp();
  const live = useTankLive(tank)!;
  const p = tank.device.pump;
  const protectedOff = p.mode === 'auto' && !p.on;
  return (
    <section className="rise rise-3 card p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 font-display text-xl font-bold"><Power className="text-ocean" /> Bomba hidroneumática</h3>
          <p className="text-sm text-mute">Fase 2 · control por relé desde el ESP32</p>
        </div>
        <span className="chip bg-raised text-sub ring-1 ring-line">Relé GPIO 23</span>
      </div>

      <div className="mt-5 flex items-center gap-5">
        <button
          onClick={() => p.mode === 'manual' && setPump(tank.id, { on: !p.on })}
          disabled={p.mode === 'auto'}
          className={cx('relative grid h-28 w-28 shrink-0 place-items-center rounded-full border-4 transition-all duration-300',
            p.on ? 'border-ok bg-ok text-white shadow-[0_0_0_10px_rgb(var(--ok)/0.15),0_20px_40px_-15px_rgb(var(--ok))]' : 'border-line bg-raised text-mute',
            p.mode === 'manual' ? 'cursor-pointer hover:scale-105 active:scale-95' : 'cursor-not-allowed')}
          aria-label={p.on ? 'Apagar bomba' : 'Encender bomba'} aria-pressed={p.on}>
          {p.on && <span className="absolute inset-0 animate-ping rounded-full bg-ok/25 [animation-duration:2.4s]" />}
          <Power size={44} strokeWidth={2.4} />
        </button>
        <div className="min-w-0">
          <div className={cx('font-display text-3xl font-extrabold', p.on ? 'text-ok' : 'text-mute')}>{p.on ? 'ENCENDIDA' : 'APAGADA'}</div>
          <p className="mt-1 text-sub">
            {protectedOff ? `Protección activa: el nivel (${Math.round(live.level?.pct ?? 0)}%) está bajo el umbral de ${tank.thresholds.critical}%. Se reactivará al recuperarse.`
              : p.mode === 'auto' ? `Se apagará sola si el nivel baja del ${tank.thresholds.critical}%.`
              : 'Toque el botón para encenderla o apagarla a distancia.'}
          </p>
          {!data.settings.simEnabled && <p className="mt-1 text-xs text-mute">La orden se entrega en la próxima sincronización del nodo.</p>}
        </div>
      </div>

      <div className="mt-5">
        <span className="label">Modo de operación</span>
        <Segmented className="w-full" value={p.mode} onChange={(mode) => setPump(tank.id, { mode, on: mode === 'auto' ? (live.level?.pct ?? 100) > tank.thresholds.critical : p.on })} options={[
          { value: 'auto', label: <span className="inline-flex items-center gap-1.5"><ShieldCheck size={17} /> Protección automática</span> },
          { value: 'manual', label: <span className="inline-flex items-center gap-1.5"><Power size={17} /> Manual</span> },
        ]} />
      </div>
    </section>
  );
}

/* ---------------- Calibración ---------------- */
function Calibration({ tank }: { tank: Tank }) {
  const { updateTank, deleteTank, toast } = useApp();
  const [geo, setGeo] = useState<Geometry>(tank.geometry);
  const [name, setName] = useState(tank.name);
  const [del, setDel] = useState(false);
  const dirty = JSON.stringify(geo) !== JSON.stringify(tank.geometry) || name !== tank.name;
  const issues = geometryIssues(geo);

  return (
    <section className="rise rise-2 card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-display text-xl font-bold"><Crosshair className="text-ocean" /> Calibración del tanque</h3>
        <span className="tnum text-sm text-mute">Capacidad útil actual {Math.round(capacityOf(tank.geometry))} L</span>
      </div>
      <div className="mb-4">
        <label htmlFor="cal-name" className="label">Nombre</label>
        <input id="cal-name" className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <GeometryForm value={geo} onChange={setGeo} deviceCode={tank.device.code} idPrefix="cal" />
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button className="btn-primary" disabled={!dirty || issues.length > 0} onClick={() => { updateTank(tank.id, { geometry: geo, name: name.trim() || tank.name }); toast({ kind: 'success', title: 'Calibración guardada', detail: 'Litros y porcentajes se recalcularon con la nueva geometría.' }); }}>
          <Save size={18} /> Guardar calibración
        </button>
        <button className="btn-ghost" disabled={!dirty} onClick={() => { setGeo(tank.geometry); setName(tank.name); }}>Descartar</button>
        <span className="ml-auto" />
        {del ? (
          <span className="flex items-center gap-2">
            <span className="text-sm font-semibold text-crit">Se borrarán sus lecturas.</span>
            <button className="btn-danger" onClick={() => deleteTank(tank.id)}><Trash2 size={18} /> Eliminar</button>
            <button className="btn-ghost" onClick={() => setDel(false)}>No</button>
          </span>
        ) : (
          <button className="btn text-crit hover:bg-crit/10" onClick={() => setDel(true)}><Trash2 size={18} /> Eliminar tanque</button>
        )}
      </div>
    </section>
  );
}

/* ---------------- Validación experimental ---------------- */
function Validation({ tank }: { tank: Tank }) {
  const { data, setValidation } = useApp();
  const rows = data.validations[tank.id] ?? [];
  const live = useTankLive(tank)!;
  const set = (r: ValidationRow[]) => setValidation(tank.id, r);
  const valid = rows.filter((r) => r.rulerCm > 0 && Number.isFinite(r.sensorCm));
  const errs = valid.map((r) => Math.abs(r.sensorCm - r.rulerCm));
  const mae = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : null;
  const rmse = errs.length ? Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length) : null;
  const maxE = errs.length ? Math.max(...errs) : null;
  const mpe = valid.length ? valid.reduce((a, r) => a + Math.abs(r.sensorCm - r.rulerCm) / r.rulerCm, 0) / valid.length * 100 : null;
  const verdict = mae === null ? null : mae <= 1 ? { cls: 'bg-ok/12 text-[rgb(4_120_87)] dark:text-ok', text: 'Dentro de la precisión típica del JSN-SR04T (±1 cm).' } : mae <= 2 ? { cls: 'bg-warn/15 text-[rgb(146_64_14)] dark:text-warn', text: 'Aceptable. Revise la verticalidad del soporte 3D.' } : { cls: 'bg-crit/12 text-crit', text: 'Error alto: verifique offset, ecos en paredes o turbulencia.' };

  function upd(id: string, p: Partial<ValidationRow>) { set(rows.map((r) => (r.id === id ? { ...r, ...p } : r))); }

  return (
    <section className="rise rise-4 card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="eyebrow">Banco de pruebas</div>
          <h3 className="flex items-center gap-2 font-display text-xl font-bold"><Activity className="text-ocean" /> Validación experimental (regla vs. sensor)</h3>
          <p className="text-sm text-mute">Mida la distancia sensor→agua con una regla o flexómetro y compárela con la lectura del JSN-SR04T.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => set([...rows, { id: uid(), rulerCm: NaN, sensorCm: Math.round((live.level?.distanceCm ?? 0) * 10) / 10 }])}>
            <Crosshair size={18} /> Capturar lectura actual
          </button>
          <button className="btn-ghost" onClick={() => set([...rows, { id: uid(), rulerCm: NaN, sensorCm: NaN }])}><Plus size={18} /> Fila</button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="overflow-x-auto rounded-2xl ring-1 ring-line">
          <table className="tnum w-full min-w-[560px] text-left">
            <thead className="bg-raised text-sm text-sub">
              <tr>
                <th className="px-3 py-2.5 font-semibold">#</th>
                <th className="px-3 py-2.5 font-semibold">Regla (cm)</th>
                <th className="px-3 py-2.5 font-semibold">Sensor (cm)</th>
                <th className="px-3 py-2.5 font-semibold">Error abs. (cm)</th>
                <th className="px-3 py-2.5 font-semibold">% Error</th>
                <th className="px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.length === 0 && <tr><td colSpan={6} className="px-3 py-8 text-center text-mute">Agregue mediciones para calcular el error del sensor.</td></tr>}
              {rows.map((r, i) => {
                const ok = r.rulerCm > 0 && Number.isFinite(r.sensorCm);
                const e = ok ? Math.abs(r.sensorCm - r.rulerCm) : null;
                const pe = ok ? (e! / r.rulerCm) * 100 : null;
                return (
                  <tr key={r.id} className="bg-surface">
                    <td className="px-3 py-1.5 text-mute">{i + 1}</td>
                    <td className="px-2 py-1.5"><input aria-label={`Regla fila ${i + 1}`} type="number" step="0.1" className="input py-2 font-mono" value={Number.isFinite(r.rulerCm) ? r.rulerCm : ''} onChange={(ev) => upd(r.id, { rulerCm: ev.target.value === '' ? NaN : Number(ev.target.value) })} /></td>
                    <td className="px-2 py-1.5"><input aria-label={`Sensor fila ${i + 1}`} type="number" step="0.1" className="input py-2 font-mono" value={Number.isFinite(r.sensorCm) ? r.sensorCm : ''} onChange={(ev) => upd(r.id, { sensorCm: ev.target.value === '' ? NaN : Number(ev.target.value) })} /></td>
                    <td className={cx('px-3 py-1.5 font-mono font-semibold', e === null ? 'text-mute' : e <= 1 ? 'text-ok' : e <= 2 ? 'text-warn' : 'text-crit')}>{e === null ? '—' : e.toFixed(2)}</td>
                    <td className="px-3 py-1.5 font-mono">{pe === null ? '—' : `${pe.toFixed(2)}%`}</td>
                    <td className="px-2 py-1.5 text-right"><button onClick={() => set(rows.filter((x) => x.id !== r.id))} className="rounded-lg p-2 text-mute hover:bg-crit/10 hover:text-crit" aria-label={`Eliminar fila ${i + 1}`}><Trash2 size={16} /></button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="grid content-start gap-3">
          <div className="rounded-2xl bg-ink p-5 text-bg">
            <div className="text-sm opacity-70">MAE · Error medio absoluto</div>
            <div className="tnum font-display text-5xl font-extrabold">{mae === null ? '—' : mae.toFixed(2)} <span className="text-xl opacity-70">cm</span></div>
            <div className="mt-1 text-xs opacity-60">MAE = Σ|sensor − regla| / n · n = {valid.length}</div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            {[['RMSE', rmse === null ? '—' : `${rmse.toFixed(2)}`], ['Máx.', maxE === null ? '—' : `${maxE.toFixed(2)}`], ['% medio', mpe === null ? '—' : `${mpe.toFixed(2)}%`]].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-raised p-2.5 ring-1 ring-line"><div className="text-xs text-mute">{k}</div><div className="tnum font-mono font-bold">{v}</div></div>
            ))}
          </div>
          {verdict && <p className={cx('rounded-xl px-3 py-2.5 text-sm font-semibold', verdict.cls)}>{verdict.text}</p>}
        </div>
      </div>
    </section>
  );
}
