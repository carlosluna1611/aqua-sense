import { useMemo, useState } from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Download, Droplets, FileSpreadsheet, Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Segmented, SectionTitle, cx } from '../components/ui';
import { consumptionBuckets, dailyConsumption, downloadText, downsample, rangeStats, sliceSince, toCSV } from '../lib/analytics';
import { capacityOf, levelFromDistance } from '../lib/physics';
import { fmt1, fmtDate, fmtDateTime, fmtInt, fmtL, fmtTime } from '../lib/format';
import { ChartTip } from './Dashboard';
import type { Tank } from '../types';

type Range = '24h' | '7d' | '30d';
const RANGE_MS: Record<Range, number> = { '24h': 86400_000, '7d': 7 * 86400_000, '30d': 30 * 86400_000 };

export function History() {
  const { active } = useApp();
  return active ? <HistoryView tank={active} /> : null;
}

function HistoryView({ tank }: { tank: Tank }) {
  const { data, now, toast } = useApp();
  const [range, setRange] = useState<Range>('7d');
  const [unit, setUnit] = useState<'pct' | 'liters'>('pct');
  const g = tank.geometry;
  const cap = capacityOf(g);
  const rs = data.readings[tank.id] ?? [];
  const lastT = rs.at(-1)?.[0] ?? now;
  const from = lastT - RANGE_MS[range];

  const inRange = useMemo(() => sliceSince(rs, from), [rs, from]);
  const series = useMemo(() => downsample(inRange, 360).map(([t, d]) => {
    const lv = levelFromDistance(g, d);
    return { t, pct: Math.round(lv.pct * 10) / 10, liters: Math.round(lv.liters), d: Math.round(d * 10) / 10 };
  }), [inRange, g]);

  const evs = useMemo(() => data.events.filter((e) => e.tankId === tank.id && e.t >= from && (e.type === 'supply' || e.type === 'critical')), [data.events, tank.id, from]);
  const markers = useMemo(() => evs.map((e) => {
    // nivel más cercano al evento
    let best = series[0];
    for (const p of series) if (Math.abs(p.t - e.t) < Math.abs((best?.t ?? 0) - e.t)) best = p;
    return best ? { id: e.id, t: best.t, y: unit === 'pct' ? best.pct : best.liters, type: e.type } : null;
  }).filter(Boolean) as { id: string; t: number; y: number; type: string }[], [evs, series, unit]);

  const bars = useMemo(() => {
    if (range === '24h') {
      const start = Math.floor(lastT / 3600_000) * 3600_000 - 23 * 3600_000;
      return consumptionBuckets(rs, g, start, 3600_000, 24).map((b, i, arr) => ({ ...b, label: fmtTime(b.t), current: i === arr.length - 1 }));
    }
    return dailyConsumption(rs, g, lastT, range === '7d' ? 7 : 30).map((d, i, arr) => ({ t: d.t, liters: d.liters, label: d.label, current: i === arr.length - 1 }));
  }, [rs, g, lastT, range]);

  const days = useMemo(() => dailyConsumption(rs, g, lastT, 8), [rs, g, lastT]);
  const today = days.at(-1)?.liters ?? 0;
  const yesterday = days.at(-2)?.liters ?? 0;
  const prev = days.slice(0, -1).filter((d) => d.liters > 0);
  const avg = prev.length ? prev.reduce((s, d) => s + d.liters, 0) / prev.length : 0;
  const barAvg = bars.length ? bars.slice(0, -1).reduce((s, b) => s + b.liters, 0) / Math.max(1, bars.length - 1) : 0;

  const stats = useMemo(() => rangeStats(inRange, g), [inRange, g]);
  const supplies = evs.filter((e) => e.type === 'supply').length;

  function exportCSV() {
    const csv = toCSV(tank, inRange);
    downloadText(`aquasense_${tank.device.code}_${range}_${new Date(lastT).toISOString().slice(0, 10)}.csv`, csv);
    toast({ kind: 'success', title: 'CSV exportado', detail: `${fmtInt(inRange.length)} lecturas de ${tank.name}.` });
  }

  const xFmt = (t: number) => (range === '24h' ? fmtTime(t) : fmtDate(t));

  return (
    <div className="grid gap-5">
      <SectionTitle eyebrow={`Historial · ${tank.name}`} title="Historial y gráficas" className="rise"
        action={
          <div className="flex flex-wrap gap-2">
            <Segmented value={range} onChange={setRange} options={[{ value: '24h', label: '24 Horas' }, { value: '7d', label: '7 Días' }, { value: '30d', label: '30 Días' }]} />
            <button className="btn-ghost" onClick={exportCSV}><Download size={18} /> Exportar .CSV</button>
          </div>
        } />

      {/* Gráfica 1 */}
      <section className="rise rise-1 card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold">Curva de nivel y volumen</h3>
            <p className="text-sm text-mute">Puntos verdes: suministros detectados · Puntos rojos: nivel crítico alcanzado</p>
          </div>
          <Segmented size="sm" value={unit} onChange={setUnit} options={[{ value: 'pct', label: 'Porcentaje' }, { value: 'liters', label: 'Litros' }]} />
        </div>
        <div className="h-72 sm:h-80">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ top: 10, right: 12, left: unit === 'pct' ? -14 : 0, bottom: 0 }}>
              <defs>
                <linearGradient id="hist-g" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="rgb(var(--ocean-soft))" stopOpacity={0.32} />
                  <stop offset="1" stopColor="rgb(var(--ocean-soft))" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} tickFormatter={xFmt} tickLine={false} axisLine={false} minTickGap={48} />
              <YAxis domain={unit === 'pct' ? [0, 100] : [0, Math.ceil(cap / 100) * 100]} tickLine={false} axisLine={false} tickFormatter={(v) => (unit === 'pct' ? `${v}%` : fmtInt(v))} width={unit === 'pct' ? 50 : 56} />
              <ReferenceLine y={unit === 'pct' ? tank.thresholds.critical : (cap * tank.thresholds.critical) / 100} stroke="rgb(var(--crit))" strokeDasharray="5 4" label={{ value: `Crítico ${tank.thresholds.critical}%`, position: 'insideBottomLeft', fill: 'rgb(var(--crit))', fontSize: 12 }} />
              <ReferenceLine y={unit === 'pct' ? tank.thresholds.full : (cap * tank.thresholds.full) / 100} stroke="rgb(var(--ok))" strokeDasharray="5 4" label={{ value: `Lleno ${tank.thresholds.full}%`, position: 'insideTopLeft', fill: 'rgb(var(--ok))', fontSize: 12 }} />
              <Tooltip content={<ChartTip />} cursor={{ stroke: 'rgb(var(--mute))', strokeDasharray: '3 3' }} />
              <Area type="monotone" dataKey={unit} stroke="rgb(var(--ocean))" strokeWidth={2} fill="url(#hist-g)" isAnimationActive={false} activeDot={{ r: 5, strokeWidth: 2, stroke: 'rgb(var(--surface))' }} />
              {markers.map((m) => (
                <ReferenceDot key={m.id} x={m.t} y={m.y} r={6} fill={m.type === 'supply' ? 'rgb(var(--ok))' : 'rgb(var(--crit))'} stroke="rgb(var(--surface))" strokeWidth={2} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Gráfica 2 */}
        <section className="rise rise-2 card p-4 sm:p-6 lg:col-span-8">
          <div className="mb-4">
            <h3 className="font-display text-xl font-bold">Consumo {range === '24h' ? 'por hora' : 'diario'}</h3>
            <p className="text-sm text-mute">Litros que salieron del tanque. Línea punteada: promedio del periodo.</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bars} margin={{ top: 8, right: 8, left: -8, bottom: 0 }} barCategoryGap={range === '30d' ? 2 : 6}>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="label" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={14} />
                <YAxis tickLine={false} axisLine={false} tickFormatter={(v) => fmtInt(v)} width={48} />
                <ReferenceLine y={barAvg} stroke="rgb(var(--sub))" strokeDasharray="4 4" />
                <Tooltip cursor={{ fill: 'rgb(var(--ocean) / 0.08)' }} content={({ active, payload }) => active && payload?.length ? (
                  <div className="tnum rounded-xl border border-line bg-surface px-3 py-2 text-sm shadow-lg">
                    <div className="text-mute">{range === '24h' ? `${fmtTime((payload[0].payload as { t: number }).t)} h` : fmtDate((payload[0].payload as { t: number }).t)}</div>
                    <div className="font-display text-lg font-bold">{fmtL(Number(payload[0].value))}</div>
                  </div>
                ) : null} />
                <Bar dataKey="liters" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                  {bars.map((b, i) => <Cell key={i} fill={b.current ? 'rgb(var(--ocean))' : 'rgb(var(--ocean-soft) / 0.38)'} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Hoy vs Ayer vs Promedio */}
        <section className="rise rise-3 card grid content-start gap-3 p-4 sm:p-6 lg:col-span-4">
          <h3 className="font-display text-xl font-bold">Hoy vs. ayer</h3>
          <Compare label="Hoy (hasta ahora)" value={today} ref1={yesterday} refLabel="vs. ayer" highlight />
          <Compare label="Ayer" value={yesterday} ref1={avg} refLabel="vs. promedio" />
          <Compare label="Promedio diario (7 días)" value={avg} />
        </section>
      </div>

      {/* Resumen estadístico */}
      <section className="rise rise-4 card p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-xl font-bold">Resumen estadístico · {range === '24h' ? 'últimas 24 horas' : range === '7d' ? 'últimos 7 días' : 'últimos 30 días'}</h3>
          <button className="btn-primary" onClick={exportCSV}><FileSpreadsheet size={18} /> Descargar datos para el informe</button>
        </div>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <Stat icon={TrendingDown} label="Nivel mínimo" value={stats ? `${fmt1(stats.min)}%` : '—'} sub={stats ? fmtDateTime(stats.minT) : ''} tone="text-crit" />
          <Stat icon={TrendingUp} label="Nivel máximo" value={stats ? `${fmt1(stats.max)}%` : '—'} sub={stats ? fmtDateTime(stats.maxT) : ''} tone="text-ok" />
          <Stat icon={ArrowDownRight} label="Total consumido" value={stats ? fmtL(stats.used) : '—'} sub={stats ? `≈ ${fmtInt(stats.used / Math.max(1, RANGE_MS[range] / 86400_000))} L/día` : ''} />
          <Stat icon={ArrowUpRight} label="Total recibido" value={stats ? fmtL(stats.gained) : '—'} sub="Agua que entró de la red" />
          <Stat icon={Droplets} label="Suministros" value={String(supplies)} sub="Detectados por software" />
          <Stat icon={FileSpreadsheet} label="Lecturas" value={fmtInt(inRange.length)} sub="Registros en el periodo" />
        </dl>
      </section>
    </div>
  );
}

function Compare({ label, value, ref1, refLabel, highlight }: { label: string; value: number; ref1?: number; refLabel?: string; highlight?: boolean }) {
  const delta = ref1 && ref1 > 0 ? ((value - ref1) / ref1) * 100 : null;
  return (
    <div className={cx('rounded-2xl p-4 ring-1', highlight ? 'bg-ocean/[0.07] ring-ocean/30' : 'bg-raised ring-line')}>
      <div className="text-sm font-semibold text-sub">{label}</div>
      <div className="mt-1 flex items-end justify-between gap-2">
        <div className="tnum font-display text-3xl font-extrabold">{fmtL(value)}</div>
        {delta !== null && (
          <div className={cx('tnum flex items-center gap-1 text-sm font-bold', Math.abs(delta) < 3 ? 'text-mute' : delta > 0 ? 'text-crit' : 'text-ok')}>
            {Math.abs(delta) < 3 ? <Minus size={15} /> : delta > 0 ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
            {delta > 0 ? '+' : ''}{fmtInt(delta)}% <span className="font-medium text-mute">{refLabel}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub, tone = 'text-ink' }: { icon: typeof Droplets; label: string; value: string; sub?: string; tone?: string }) {
  return (
    <div className="rounded-2xl bg-raised p-4 ring-1 ring-line">
      <dt className="flex items-center gap-1.5 text-sm text-mute"><Icon size={15} /> {label}</dt>
      <dd className={cx('tnum mt-1 font-display text-2xl font-extrabold', tone)}>{value}</dd>
      {sub && <dd className="text-xs text-mute">{sub}</dd>}
    </div>
  );
}
