import { useMemo, useState } from 'react';
import { AlertTriangle, BellRing, CheckCircle2, Droplets, Mail, MessageCircle, Power, RefreshCw, Settings2, ShieldAlert, Smartphone, Volume2, WifiOff, FlaskConical } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { SectionTitle, Segmented, Switch, cx } from '../components/ui';
import { ThresholdSlider } from './Onboarding';
import type { EventType, TankEvent } from '../types';
import { fmtInt, fmtTime } from '../lib/format';
import { requestNotify } from '../lib/platform';

const META: Record<EventType, { icon: typeof Droplets; cls: string; label: string }> = {
  supply: { icon: Droplets, cls: 'bg-ok text-white', label: 'Suministro' },
  critical: { icon: ShieldAlert, cls: 'bg-crit text-white', label: 'Crítico' },
  leak: { icon: AlertTriangle, cls: 'bg-warn text-[#1f1300]', label: 'Descenso anormal' },
  reconnect: { icon: RefreshCw, cls: 'bg-ocean text-white', label: 'Wi-Fi' },
  offline: { icon: WifiOff, cls: 'bg-idle text-[#0b1620]', label: 'Wi-Fi' },
  full: { icon: CheckCircle2, cls: 'bg-ok/20 text-[rgb(4_120_87)] dark:text-ok', label: 'Lleno' },
  pump: { icon: Power, cls: 'bg-ink text-bg', label: 'Bomba' },
  test: { icon: FlaskConical, cls: 'bg-raised text-sub ring-1 ring-line', label: 'Prueba' },
  config: { icon: Settings2, cls: 'bg-raised text-sub ring-1 ring-line', label: 'Configuración' },
};

const FILTERS: { v: string; label: string; types: EventType[] | null }[] = [
  { v: 'all', label: 'Todos', types: null },
  { v: 'supply', label: 'Suministros', types: ['supply', 'full'] },
  { v: 'critical', label: 'Críticos', types: ['critical', 'pump'] },
  { v: 'leak', label: 'Descensos', types: ['leak'] },
  { v: 'wifi', label: 'Wi-Fi', types: ['reconnect', 'offline'] },
  { v: 'config', label: 'Ajustes', types: ['config', 'test'] },
];

function dayLabel(t: number, now: number) {
  const d = new Date(t); d.setHours(0, 0, 0, 0);
  const n = new Date(now); n.setHours(0, 0, 0, 0);
  const diff = Math.round((n.getTime() - d.getTime()) / 86400_000);
  if (diff === 0) return 'Hoy';
  if (diff === 1) return 'Ayer';
  return d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function Events() {
  const { active, data, now, myTanks, updateTank, setNotifications, testAlert, toast } = useApp();
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const [filter, setFilter] = useState('all');
  const [limit, setLimit] = useState(60);

  const ids = useMemo(() => new Set(scope === 'one' && active ? [active.id] : myTanks.map((t) => t.id)), [scope, active, myTanks]);
  const types = FILTERS.find((f) => f.v === filter)?.types;
  const list = useMemo(() => data.events.filter((e) => ids.has(e.tankId) && (!types || types.includes(e.type))).sort((a, b) => b.t - a.t), [data.events, ids, types]);
  const groups = useMemo(() => {
    const out: { label: string; items: TankEvent[] }[] = [];
    for (const e of list.slice(0, limit)) {
      const l = dayLabel(e.t, now);
      if (out.at(-1)?.label !== l) out.push({ label: l, items: [] });
      out.at(-1)!.items.push(e);
    }
    return out;
  }, [list, limit, now]);
  const nameOf = (id: string) => myTanks.find((t) => t.id === id)?.name ?? '';

  if (!active) return null;
  const n = active.notifications;

  async function togglePush(v: boolean) {
    if (v) {
      const p = await requestNotify();
      if (p === 'denied') toast({ kind: 'error', title: 'Notificaciones bloqueadas', detail: 'Habilítelas en la configuración del navegador para este sitio.' });
      if (p === 'unsupported') toast({ kind: 'info', title: 'Este navegador no admite notificaciones', detail: 'Las alertas se seguirán mostrando en pantalla.' });
    }
    setNotifications(active!.id, { push: v });
  }

  return (
    <div className="grid gap-5">
      <SectionTitle className="rise" eyebrow="Eventos y alertas" title="Lo que ha pasado con su agua" />
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Timeline */}
        <section className="rise rise-1 card p-4 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Segmented size="sm" value={scope} onChange={setScope} options={[{ value: 'one', label: active.name }, { value: 'all', label: 'Todos los tanques' }]} />
          </div>
          <div className="scroll-x -mx-1 mb-5 flex gap-2 px-1">
            {FILTERS.map((f) => (
              <button key={f.v} onClick={() => setFilter(f.v)} className={cx('shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition', filter === f.v ? 'border-ink bg-ink text-bg' : 'border-line bg-raised text-sub hover:text-ink')}>{f.label}</button>
            ))}
          </div>
          {groups.length === 0 && <p className="py-10 text-center text-mute">No hay eventos con este filtro.</p>}
          <div className="grid gap-6">
            {groups.map((g) => (
              <div key={g.label}>
                <div className="eyebrow mb-3 first-letter:uppercase">{g.label}</div>
                <ol className="relative grid gap-1 before:absolute before:bottom-3 before:left-[19px] before:top-3 before:w-[2px] before:bg-line">
                  {g.items.map((e) => {
                    const m = META[e.type];
                    return (
                      <li key={e.id} className="relative flex gap-3 rounded-2xl p-2 transition hover:bg-raised">
                        <span className={cx('relative z-[1] grid h-10 w-10 shrink-0 place-items-center rounded-full ring-4 ring-surface', m.cls)}><m.icon size={18} /></span>
                        <div className="min-w-0 flex-1 pt-0.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                            <span className="font-bold leading-snug">{e.title}</span>
                            <span className="tnum shrink-0 text-sm text-mute">{fmtTime(e.t)}</span>
                          </div>
                          <p className="text-[0.95rem] text-sub">{e.detail}</p>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {scope === 'all' && <span className="chip bg-raised text-sub ring-1 ring-line">{nameOf(e.tankId)}</span>}
                            {e.type === 'supply' && e.liters !== undefined && <span className="chip bg-ok/12 text-[rgb(4_120_87)] dark:text-ok">+{fmtInt(e.liters)} L</span>}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            ))}
          </div>
          {list.length > limit && <button className="btn-ghost mt-5 w-full" onClick={() => setLimit(limit + 60)}>Ver más eventos ({list.length - limit})</button>}
        </section>

        {/* Reglas */}
        <section className="rise rise-2 grid content-start gap-5 lg:col-span-5">
          <div className="card grid gap-6 p-4 sm:p-6">
            <div>
              <div className="eyebrow">Reglas de {active.name}</div>
              <h3 className="font-display text-xl font-bold">Umbrales de alerta</h3>
            </div>
            <ThresholdSlider id="ev-crit" tone="crit" label="Nivel crítico" value={active.thresholds.critical} min={5} max={45}
              onChange={(critical) => updateTank(active.id, { thresholds: { ...active.thresholds, critical } })}
              help="Protege la bomba hidroneumática contra trabajo en seco." />
            <ThresholdSlider id="ev-full" tone="ok" label="Tanque lleno" value={active.thresholds.full} min={60} max={100}
              onChange={(full) => updateTank(active.id, { thresholds: { ...active.thresholds, full } })} />
          </div>

          <div className="card p-4 sm:p-6">
            <h3 className="mb-3 font-display text-xl font-bold">Cómo quiere enterarse</h3>
            <ul className="grid divide-y divide-line">
              <NotifRow icon={Smartphone} title="Notificaciones push" sub="En este teléfono o computadora" checked={n.push} onChange={togglePush} id="n-push" />
              <NotifRow icon={Volume2} title="Sonido de alarma" sub="Pitido al llegar el agua o en nivel crítico" checked={n.sound} onChange={(v) => setNotifications(active.id, { sound: v })} id="n-sound" />
              <NotifRow icon={Mail} title="Correo electrónico" sub="Se envía desde Supabase Edge Functions" checked={n.email} onChange={(v) => setNotifications(active.id, { email: v })} id="n-mail" />
              <NotifRow icon={MessageCircle} title="Telegram" sub="Bot @AquaSenseBot (requiere vincular chat)" checked={n.telegram} onChange={(v) => setNotifications(active.id, { telegram: v })} id="n-tg" />
            </ul>
            <button className="btn-danger mt-5 w-full py-3.5 text-lg" onClick={() => testAlert(active.id)}>
              <BellRing size={20} /> Disparar alerta de prueba en pantalla
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}

function NotifRow({ icon: Icon, title, sub, checked, onChange, id }: { icon: typeof Mail; title: string; sub: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-raised text-sub ring-1 ring-line"><Icon size={19} /></span>
      <label htmlFor={id} className="min-w-0 flex-1 cursor-pointer">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-mute">{sub}</span>
      </label>
      <Switch id={id} checked={checked} onChange={onChange} label={title} />
    </li>
  );
}
