import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity, AlertTriangle, ArrowRight, BatteryCharging, CloudOff, Droplets, Hourglass, Plus, RefreshCw, ShieldAlert, Timer, TrendingDown, TrendingUp, Wifi, WifiOff, Waves,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import { useTankLive, type TankLive } from '../store/useTankLive';
import { TankVisual } from '../components/TankVisual';
import { SignalBars, StateChip, StateDot, cx, STATE_TEXT } from '../components/ui';
import { downsample, sliceSince, type BannerKind } from '../lib/analytics';
import { capacityOf, levelFromDistance } from '../lib/physics';
import { fmt1, fmtAgo, fmtDuration, fmtFlow, fmtInt, fmtL, fmtTime } from '../lib/format';
import type { Tank } from '../types';

export function useBrowserOnline() {
  const [on, setOn] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}

export function Dashboard() {
  const { active, view, myTanks, setWizardOpen } = useApp();
  if (!myTanks.length || !active) return <EmptyState onAdd={() => setWizardOpen(true)} />;
  return view === 'grid' ? <MultiGrid /> : <SingleView tank={active} />;
}

function EmptyState({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="rise mx-auto mt-6 max-w-xl text-center">
      <div className="mx-auto w-48 opacity-90"><TankVisual shape="cilindrico" pct={8} state="normal" heightCm={105} offsetCm={25} compact /></div>
      <h1 className="mt-4 font-display text-3xl font-extrabold">Vincule su primer tanque</h1>
      <p className="mt-2 text-lg text-sub">En 3 pasos: registre el nodo ESP32, describa su tanque y elija cuándo quiere que le avisemos.</p>
      <button className="btn-primary mt-6 px-6 py-3.5 text-lg" onClick={onAdd}><Plus /> Agregar tanque</button>
    </div>
  );
}

/* ================================================================== */
/* Vista individual                                                    */
/* ================================================================== */
function SingleView({ tank }: { tank: Tank }) {
  const live = useTankLive(tank)!;
  const { ping, pingAt, data, now, simOpen } = useApp();
  // Con el simulador abierto en escritorio hay menos ancho: el tablero se apila hasta 2xl.
  const L = simOpen ? { grid: '2xl:grid-cols-12', a: '2xl:col-span-5', b: '2xl:col-span-7' } : { grid: 'lg:grid-cols-12', a: 'lg:col-span-5', b: 'lg:col-span-7' };
  const browserOnline = useBrowserOnline();
  const [burst, setBurst] = useState(false);
  const lastPing = pingAt[tank.id] ?? 0;
  useEffect(() => {
    if (!lastPing) return;
    setBurst(true);
    const h = setTimeout(() => setBurst(false), 2200);
    return () => clearTimeout(h);
  }, [lastPing]);

  const lv = live.level;
  const banner: BannerKind = !browserOnline ? 'offline' : live.banner;
  const lastT = data.readings[tank.id]?.at(-1)?.[0];

  return (
    <div className="grid gap-5">
      <div className="rise flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <div className="eyebrow flex items-center gap-2">
            <StateDot state={live.online ? live.state : 'off'} live={live.online} /> {tank.device.code} · {tank.geometry.shape === 'cilindrico' ? 'Cilíndrico' : 'Rectangular'} · {fmtInt(live.cap)} L
          </div>
          <h1 className="mt-1 font-display text-[2rem] font-extrabold leading-tight sm:text-4xl">{tank.name}</h1>
        </div>
        <button className="btn-primary py-3" onClick={() => ping(tank.id)}>
          <RefreshCw size={19} className={cx(burst && 'spin')} /> Actualizar lectura ahora
        </button>
      </div>

      <div className={cx('grid gap-5', L.grid)}>
        {/* Tanque */}
        <section className={cx('rise rise-1 card relative flex flex-col gap-5 overflow-hidden p-5 sm:p-6', L.a)}>
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="mx-auto w-full max-w-[300px]">
              <TankVisual
                shape={tank.geometry.shape} pct={lv?.pct ?? 0} state={live.state} heightCm={tank.geometry.heightCm} offsetCm={tank.geometry.offsetCm}
                distanceCm={lv?.distanceCm} criticalPct={tank.thresholds.critical} fullPct={tank.thresholds.full}
                online={live.online} filling={live.filling} burst={burst}
              />
            </div>
            <div className="text-center sm:text-left">
              <div className="eyebrow">Nivel actual</div>
              <div className={cx('tnum font-display text-[5.5rem] font-extrabold leading-[0.9] tracking-tight transition-colors sm:text-[6.5rem]', live.online ? STATE_TEXT[live.state] : 'text-idle')}>
                {lv ? Math.round(lv.pct) : '—'}<span className="text-[0.45em] align-top">%</span>
              </div>
              <div className="tnum mt-2 font-display text-2xl font-bold">{lv ? fmtL(lv.liters) : '—'} <span className="text-lg font-semibold text-mute">de {fmtL(live.cap)}</span></div>
              <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start"><StateChip state={live.state} /></div>
              <dl className="tnum mt-4 grid grid-cols-2 gap-2 text-left text-sm">
                <div className="rounded-xl bg-raised p-2.5 ring-1 ring-line"><dt className="text-mute">Altura de agua</dt><dd className="font-mono font-semibold">{lv ? `${fmt1(lv.hWaterCm)} cm` : '—'}</dd></div>
                <div className="rounded-xl bg-raised p-2.5 ring-1 ring-line"><dt className="text-mute">Sensor (d)</dt><dd className="font-mono font-semibold">{lv ? `${fmt1(lv.distanceCm)} cm` : '—'}</dd></div>
              </dl>
              {lastT && <p className="mt-3 text-sm text-mute">Última lectura {fmtTime(lastT)} · {fmtAgo(now - lastT)}</p>}
            </div>
          </div>
          {lv && <LiveFormula tank={tank} d={lv.distanceCm} h={lv.hWaterCm} pct={lv.pct} liters={lv.liters} />}
        </section>

        <div className={cx('grid content-start gap-5', L.b)}>
          <StatusBanner kind={banner} live={live} tank={tank} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <KpiAutonomy live={live} />
            <KpiFlow live={live} />
            <KpiSupply live={live} now={now} />
            <KpiNode live={live} tank={tank} />
          </div>
          <MiniChart tank={tank} />
        </div>
      </div>
    </div>
  );
}

/* ---------------- Cálculo en vivo (las fórmulas con los números reales) ---------------- */
function LiveFormula({ tank, d, h, pct, liters }: { tank: Tank; d: number; h: number; pct: number; liters: number }) {
  const g = tank.geometry;
  const n = (v: number) => fmt1(v);
  const litersEq = g.method === 'dimensiones'
    ? g.shape === 'cilindrico' ? `π × ${n(g.radiusCm ?? 0)}² × ${n(h)} / 1000` : `${n(g.lengthCm ?? 0)} × ${n(g.widthCm ?? 0)} × ${n(h)} / 1000`
    : `${fmtInt(g.capacityL)} × ${n(h)} / ${n(g.heightCm)}`;
  const rows: [string, string, string][] = [
    ['h agua', `${n(g.heightCm)} − (${n(d)} − ${n(g.offsetCm)})`, `${n(h)} cm`],
    ['Nivel', `${n(h)} / ${n(g.heightCm)} × 100`, `${n(pct)} %`],
    ['Volumen', litersEq, `${fmtInt(liters)} L`],
  ];
  return (
    <div className="mt-auto rounded-2xl bg-raised p-4 ring-1 ring-line">
      <div className="eyebrow mb-2 flex items-center justify-between"><span>Cálculo en vivo</span><span className="normal-case tracking-normal">d medido por el JSN-SR04T</span></div>
      <dl className="tnum grid gap-1.5 font-mono text-[0.82rem]">
        {rows.map(([k, eq, r]) => (
          <div key={k} className="grid grid-cols-[4.5rem_1fr_auto] items-baseline gap-2">
            <dt className="font-sans font-semibold text-sub">{k}</dt>
            <dd className="truncate text-mute">{eq}</dd>
            <dd className="font-bold text-ink">= {r}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ---------------- Banner dinámico ---------------- */
const BANNERS: Record<BannerKind, { cls: string; icon: typeof Waves; title: string; text: (l: TankLive, t: Tank) => string }> = {
  supply: { cls: 'bg-ok text-white', icon: Droplets, title: '¡LLEGÓ EL AGUA!', text: (l) => `Suministro detectado (${fmtFlow(l.flow).value} ${fmtFlow(l.flow).unit}). El tanque se está llenando.` },
  normal: { cls: 'bg-ocean text-white', icon: Waves, title: 'ESTADO NORMAL', text: (l) => `Consumo habitual${l.avgLph ? ` · promedio ${fmtInt(l.avgLph)} L/h` : ''}.` },
  anomaly: { cls: 'bg-warn text-[#1f1300]', icon: AlertTriangle, title: 'ATENCIÓN', text: (l) => `Descenso de nivel inusual detectado (${fmtFlow(l.flow).value} ${fmtFlow(l.flow).unit}). Posible fuga o alto uso.` },
  critical: { cls: 'bg-crit text-white', icon: ShieldAlert, title: 'NIVEL CRÍTICO', text: (_l, t) => `Por debajo de ${t.thresholds.critical}%: apague o proteja la bomba hidroneumática. Bomba ${t.device.pump.on ? 'ENCENDIDA' : 'APAGADA'}.` },
  offline: { cls: 'bg-[rgb(var(--idle))] text-[#0b1620]', icon: CloudOff, title: 'MODO OFFLINE', text: () => 'Mostrando la última lectura guardada en memoria.' },
  nodata: { cls: 'bg-raised text-ink ring-1 ring-line', icon: Hourglass, title: 'ESPERANDO DATOS', text: (_l, t) => `Aún no llegan lecturas de ${t.device.code}.` },
};

function StatusBanner({ kind, live, tank }: { kind: BannerKind; live: TankLive; tank: Tank }) {
  const b = BANNERS[kind];
  return (
    <div key={kind} className={cx('pop relative flex items-center gap-4 overflow-hidden rounded-2xl p-4 sm:p-5', b.cls)} role="status">
      <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white/20">
        {kind !== 'normal' && kind !== 'nodata' && <span className="absolute inset-0 animate-ping rounded-2xl bg-white/20" />}
        <b.icon size={30} />
      </span>
      <div className="relative min-w-0">
        <div className="font-display text-xl font-extrabold tracking-wide sm:text-2xl">{b.title}</div>
        <div className="text-[1rem] font-medium opacity-95">{b.text(live, tank)}</div>
      </div>
      <svg className="pointer-events-none absolute -bottom-1 right-0 h-10 w-2/3 opacity-20" viewBox="0 0 400 40" preserveAspectRatio="none" aria-hidden>
        <path d="M0 20 Q50 0 100 20 T200 20 T300 20 T400 20 V40 H0Z" fill="currentColor" />
      </svg>
    </div>
  );
}

/* ---------------- KPIs ---------------- */
function Kpi({ icon: Icon, label, value, unit, sub, tone = 'text-ink', children, delay }: { icon: typeof Waves; label: string; value: string; unit?: string; sub?: string; tone?: string; children?: React.ReactNode; delay: number }) {
  return (
    <div className={cx('rise card flex flex-col gap-1 p-4 sm:p-5', `rise-${delay}`)}>
      <div className="flex items-center gap-2 text-sub">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-raised ring-1 ring-line"><Icon size={19} /></span>
        <span className="font-semibold">{label}</span>
        <span className="ml-auto">{children}</span>
      </div>
      <div className={cx('tnum mt-2 font-display text-[2rem] font-extrabold leading-none', tone)}>
        {value} {unit && <span className="text-lg font-bold text-mute">{unit}</span>}
      </div>
      {sub && <div className="text-sm text-mute">{sub}</div>}
    </div>
  );
}

function KpiAutonomy({ live }: { live: TankLive }) {
  const h = live.autonomyH;
  const tone = h === null ? 'text-ink' : h < 12 ? 'text-crit' : h < 24 ? 'text-warn' : 'text-ink';
  return <Kpi delay={1} icon={Timer} label="Autonomía estimada" value={fmtDuration(h)} tone={tone}
    sub={live.avgLph ? `Al ritmo de las últimas 48 h: ${fmtInt(live.avgLph)} L/h` : 'Calculando consumo promedio…'} />;
}

function KpiFlow({ live }: { live: TankLive }) {
  const f = fmtFlow(live.flow);
  const pos = (live.flow ?? 0) > 0.05;
  const tone = live.banner === 'anomaly' ? 'text-warn' : pos ? 'text-ok' : 'text-ink';
  return (
    <Kpi delay={2} icon={Activity} label="Flujo inferido" value={f.value} unit={f.unit} tone={tone}
      sub={pos ? 'Llenando · ΔV/Δt de los últimos 12 min' : 'Vaciando · ΔV/Δt de los últimos 12 min'}>
      {pos ? <TrendingUp className="text-ok" size={20} /> : <TrendingDown className="text-mute" size={20} />}
    </Kpi>
  );
}

function KpiSupply({ live, now }: { live: TankLive; now: number }) {
  const s = live.lastSupply;
  return <Kpi delay={3} icon={Droplets} label="Último suministro" value={s ? fmtAgo(now - s.t).replace('hace ', '') : '—'} unit={s ? 'atrás' : undefined}
    sub={s ? `${s.liters !== undefined ? `+${fmtInt(s.liters)} L` : ''} · ${new Date(s.t).toLocaleString('es-MX', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Aún no se ha detectado entrada de agua'} />;
}

function KpiNode({ live, tank }: { live: TankLive; tank: Tank }) {
  const d = tank.device;
  return (
    <Kpi delay={4} icon={live.online ? Wifi : WifiOff} label="Salud del nodo" value={live.online ? 'En línea' : 'Sin conexión'} tone={live.online ? 'text-ok' : 'text-idle'}
      sub={`${d.rssi} dBm · reportó ${fmtAgo(live.lastSeenAgo)}${d.buffer.length ? ` · ${d.buffer.length} en buffer` : ''}`}>
      <SignalBars rssi={d.rssi} online={live.online} />
    </Kpi>
  );
}

/* ---------------- Mini gráfica 24 h ---------------- */
function MiniChart({ tank }: { tank: Tank }) {
  const { data } = useApp();
  const rs = data.readings[tank.id];
  const lastT = rs?.at(-1)?.[0] ?? 0;
  const series = useMemo(() => {
    if (!rs?.length) return [];
    return downsample(sliceSince(rs, lastT - 86400_000), 160).map(([t, d]) => {
      const lv = levelFromDistance(tank.geometry, d);
      return { t, pct: Math.round(lv.pct * 10) / 10, liters: Math.round(lv.liters) };
    });
  }, [rs, tank.geometry, lastT]);

  return (
    <section className="rise rise-4 card p-4 sm:p-5">
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-display text-lg font-bold">Últimas 24 horas</h3>
        <span className="text-sm text-mute">Nivel (%)</span>
      </div>
      <div className="h-40">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
            <defs>
              <linearGradient id="mini-g" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="rgb(var(--ocean-soft))" stopOpacity={0.35} />
                <stop offset="1" stopColor="rgb(var(--ocean-soft))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="0" />
            <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} tickFormatter={fmtTime} tickLine={false} axisLine={false} minTickGap={40} />
            <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} />
            <ReferenceLine y={tank.thresholds.critical} stroke="rgb(var(--crit))" strokeDasharray="4 4" strokeOpacity={0.7} />
            <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgb(var(--mute))', strokeDasharray: '3 3' }} />
            <Area type="monotone" dataKey="pct" stroke="rgb(var(--ocean))" strokeWidth={2} fill="url(#mini-g)" isAnimationActive={false} activeDot={{ r: 5, strokeWidth: 2, stroke: 'rgb(var(--surface))' }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

export function ChartTip({ active, payload }: { active?: boolean; payload?: { payload: { t: number; pct: number; liters: number; d?: number } }[] }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="tnum rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lg">
      <div className="text-mute">{new Date(p.t).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>
      <div className="font-display text-lg font-bold">{fmt1(p.pct)}% <span className="text-sm font-semibold text-sub">· {fmtInt(p.liters)} L</span></div>
      {p.d !== undefined && <div className="font-mono text-xs text-mute">d = {fmt1(p.d)} cm</div>}
    </div>
  );
}

/* ================================================================== */
/* Vista multitanque / condominio                                      */
/* ================================================================== */
function MultiGrid() {
  const { myTanks } = useApp();
  return (
    <div className="grid gap-5">
      <div className="rise">
        <div className="eyebrow">Vista condominio</div>
        <h1 className="mt-1 font-display text-[2rem] font-extrabold leading-tight sm:text-4xl">Todos los tanques</h1>
      </div>
      <Consolidated />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {myTanks.map((t, i) => <TankCard key={t.id} tank={t} i={i} />)}
      </div>
    </div>
  );
}

function Consolidated() {
  const { myTanks, data, now } = useApp();
  const rows = myTanks.map((t) => {
    const rs = data.readings[t.id];
    const last = rs?.at(-1);
    const lv = last ? levelFromDistance(t.geometry, last[1]) : null;
    return { t, lv };
  });
  const total = rows.reduce((s, r) => s + (r.lv?.liters ?? 0), 0);
  const totalCap = Math.max(1, myTanks.reduce((s, t) => s + capacityOf(t.geometry), 0));
  const online = myTanks.filter((t) => (data.settings.simEnabled ? t.device.online : now - t.device.lastSeen < 180_000)).length;
  const alerts = rows.filter((r) => r.lv && r.lv.pct <= r.t.thresholds.critical).length + myTanks.filter((t) => data.sim[t.id]?.det.leak).length;

  return (
    <section className="rise rise-1 card overflow-hidden">
      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[1.3fr_1fr]">
        <div>
          <div className="eyebrow">Volumen total consolidado</div>
          <div className="tnum mt-1 font-display text-5xl font-extrabold leading-none sm:text-6xl">{fmtInt(total)} <span className="text-2xl text-mute">L</span></div>
          <div className="mt-1 text-sub">de {fmtL(totalCap)} en {myTanks.length} tanques · {Math.round((total / totalCap) * 100)}% de la reserva total</div>
          <div className="mt-5 flex h-5 w-full gap-[2px] overflow-hidden rounded-full bg-line">
            {rows.map(({ t, lv }) => lv && (
              <div key={t.id} title={`${t.name}: ${fmtL(lv.liters)}`} className={cx('h-full transition-all duration-700', lv.pct <= t.thresholds.critical ? 'bg-crit' : lv.pct <= 40 ? 'bg-warn' : lv.pct > 75 ? 'bg-ok' : 'bg-ocean')} style={{ width: `${(lv.liters / totalCap) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {rows.map(({ t, lv }) => (
              <li key={t.id} className="flex items-center gap-1.5 text-sub"><StateDot state={lv ? (lv.pct <= t.thresholds.critical ? 'crit' : lv.pct <= 40 ? 'warn' : lv.pct > 75 ? 'ok' : 'normal') : 'off'} /> {t.name} <b className="tnum text-ink">{lv ? fmtL(lv.liters) : '—'}</b></li>
            ))}
          </ul>
        </div>
        <div className="grid grid-cols-2 gap-3 self-center">
          <MiniStat icon={Wifi} label="Nodos en línea" value={`${online}/${myTanks.length}`} tone={online === myTanks.length ? 'text-ok' : 'text-warn'} />
          <MiniStat icon={AlertTriangle} label="Alertas activas" value={String(alerts)} tone={alerts ? 'text-crit' : 'text-ok'} />
          <MiniStat icon={BatteryCharging} label="Capacidad total" value={fmtL(totalCap)} />
          <MiniStat icon={Droplets} label="Disponible" value={`${Math.round((total / totalCap) * 100)}%`} />
        </div>
      </div>
    </section>
  );
}

function MiniStat({ icon: Icon, label, value, tone = 'text-ink' }: { icon: typeof Wifi; label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-raised p-3.5 ring-1 ring-line">
      <div className="flex items-center gap-1.5 text-sm text-mute"><Icon size={15} /> {label}</div>
      <div className={cx('tnum mt-1 font-display text-2xl font-extrabold', tone)}>{value}</div>
    </div>
  );
}

function TankCard({ tank, i }: { tank: Tank; i: number }) {
  const live = useTankLive(tank)!;
  const { setActive, setView } = useApp();
  const lv = live.level;
  const badges: { label: string; cls: string }[] = [];
  if (live.banner === 'critical') badges.push({ label: 'Nivel crítico', cls: 'bg-crit/12 text-crit' });
  if (live.banner === 'anomaly') badges.push({ label: 'Descenso inusual', cls: 'bg-warn/15 text-[rgb(146_64_14)] dark:text-warn' });
  if (live.banner === 'supply') badges.push({ label: 'Llegando agua', cls: 'bg-ok/12 text-[rgb(4_120_87)] dark:text-ok' });
  if (!tank.device.pump.on) badges.push({ label: 'Bomba apagada', cls: 'bg-idle/20 text-sub' });

  return (
    <button onClick={() => { setActive(tank.id); setView('single'); }}
      className={cx('rise card group flex items-stretch gap-4 p-4 text-left transition hover:-translate-y-0.5 hover:border-ocean/50 hover:shadow-[0_18px_40px_-24px_rgb(var(--ocean)/0.6)]', `rise-${Math.min(4, i + 1)}`)}>
      <div className="w-[6.5rem] shrink-0">
        <TankVisual shape={tank.geometry.shape} pct={lv?.pct ?? 0} state={live.state} heightCm={tank.geometry.heightCm} offsetCm={tank.geometry.offsetCm} online={live.online} filling={live.filling} compact />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate font-display text-lg font-bold leading-tight">{tank.name}</div>
            <div className="font-mono text-xs text-mute">{tank.device.code}</div>
          </div>
          <span className={cx('chip shrink-0', live.online ? 'bg-ok/12 text-[rgb(4_120_87)] dark:text-ok' : 'bg-idle/20 text-sub')}>
            {live.online ? <Wifi size={12} /> : <WifiOff size={12} />} {live.online ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className={cx('tnum mt-2 font-display text-5xl font-extrabold leading-none', live.online ? STATE_TEXT[live.state] : 'text-idle')}>{lv ? Math.round(lv.pct) : '—'}<span className="text-2xl">%</span></div>
        <div className="tnum mt-1 text-sm font-semibold text-sub">{lv ? fmtL(lv.liters) : '—'} de {fmtL(live.cap)}</div>
        <div className="mt-2 flex items-center gap-1.5 text-sm text-mute"><Timer size={14} /> Autonomía {fmtDuration(live.autonomyH)}</div>
        {badges.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{badges.map((b) => <span key={b.label} className={cx('chip', b.cls)}>{b.label}</span>)}</div>}
        <div className="mt-auto flex items-center gap-1 pt-2 text-sm font-semibold text-ocean opacity-0 transition group-hover:opacity-100">Ver detalle <ArrowRight size={15} /></div>
      </div>
    </button>
  );
}
