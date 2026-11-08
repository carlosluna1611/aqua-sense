import { type ReactNode } from 'react';
import {
  AlertTriangle, Bell, CheckCircle2, Cpu, FlaskConical, History, Home, Info, LayoutGrid, LogOut, Monitor, Moon, Plus,
  PowerOff, RefreshCw, Square, Sun, Waves, WifiOff, X, Droplets, Zap,
} from 'lucide-react';
import { useApp, type Toast } from '../store/AppContext';
import { tankSnapshot } from '../lib/analytics';
import { isOnline } from '../store/useTankLive';
import { Logo } from './Logo';
import { StateDot, cx } from './ui';
import type { Tab } from '../types';

const NAV: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'inicio', label: 'Inicio', icon: Home },
  { id: 'historial', label: 'Historial', icon: History },
  { id: 'eventos', label: 'Alertas', icon: Bell },
  { id: 'dispositivo', label: 'Dispositivo', icon: Cpu },
  { id: 'laboratorio', label: 'Laboratorio', icon: FlaskConical },
];

export function ThemeButton({ className }: { className?: string }) {
  const { data, setSettings } = useApp();
  const t = data.settings.theme;
  const next = t === 'system' ? 'light' : t === 'light' ? 'dark' : 'system';
  const Icon = t === 'system' ? Monitor : t === 'light' ? Sun : Moon;
  const label = { system: 'Tema del sistema', light: 'Modo claro', dark: 'Modo oscuro' }[t];
  return (
    <button onClick={() => setSettings({ theme: next })} className={cx('grid h-11 w-11 place-items-center rounded-xl border border-line bg-surface text-sub transition hover:text-ocean', className)} title={`${label} (cambiar)`} aria-label={`${label}. Cambiar tema`}>
      <Icon size={20} />
    </button>
  );
}

function TankPills() {
  const { myTanks, active, data, now, setActive, setView, view, setWizardOpen, tab, setTab } = useApp();
  return (
    <div className="scroll-x -mx-1 flex items-center gap-2 px-1 py-1">
      {myTanks.map((t) => {
        const s = tankSnapshot(t, data.readings[t.id]);
        const on = isOnline(t, now, data.settings.simEnabled);
        const isActive = active?.id === t.id && view === 'single';
        return (
          <button key={t.id}
            onClick={() => { setActive(t.id); setView('single'); if (tab === 'laboratorio') setTab('inicio'); }}
            className={cx('flex shrink-0 items-center gap-2 rounded-full border py-2 pl-3 pr-3.5 text-[0.95rem] font-semibold transition',
              isActive ? 'border-ocean bg-ocean text-white shadow-[0_8px_20px_-10px_rgb(var(--ocean))]' : 'border-line bg-surface text-ink hover:border-ocean/50')}
            aria-pressed={isActive}>
            <StateDot state={!on ? 'off' : s?.state ?? 'off'} live={on} className={cx(isActive && 'ring-2 ring-white/90')} />
            <span className="max-w-[11rem] truncate">{t.name}</span>
            <span className={cx('tnum font-display font-bold', isActive ? 'text-white' : 'text-sub')}>{s ? `${Math.round(s.pct)}%` : '—'}</span>
          </button>
        );
      })}
      <button onClick={() => setWizardOpen(true)} className="flex shrink-0 items-center gap-1.5 rounded-full border border-dashed border-ocean/50 px-3.5 py-2 text-[0.95rem] font-semibold text-ocean transition hover:bg-ocean/10">
        <Plus size={17} /> Agregar
      </button>
    </div>
  );
}

function ViewToggle() {
  const { view, setView, tab, setTab, myTanks } = useApp();
  if (myTanks.length < 1) return null;
  const grid = view === 'grid' && tab === 'inicio';
  return (
    <button onClick={() => { setTab('inicio'); setView(grid ? 'single' : 'grid'); }}
      className={cx('flex h-11 shrink-0 items-center gap-2 rounded-xl border px-3.5 font-semibold transition', grid ? 'border-ocean bg-ocean/10 text-ocean' : 'border-line bg-surface text-sub hover:text-ocean')}>
      {grid ? <Square size={18} /> : <LayoutGrid size={18} />}
      <span className="hidden sm:inline">{grid ? 'Vista individual' : 'Ver todos'}</span>
    </button>
  );
}

function ModeChip() {
  const { data, setSimOpen, setTab } = useApp();
  const s = data.settings;
  return s.simEnabled ? (
    <button onClick={() => setSimOpen(true)} className="chip shrink-0 bg-warn/15 py-1.5 text-[rgb(146_64_14)] dark:text-warn" title="Abrir simulador">
      <FlaskConical size={14} /> Simulación{s.simSpeed > 1 ? ` ×${s.simSpeed}` : ''}
    </button>
  ) : (
    <button onClick={() => setTab('laboratorio')} className="chip shrink-0 bg-ok/12 py-1.5 text-[rgb(4_120_87)] dark:text-ok">
      <Zap size={14} /> Hardware real
    </button>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { tab, setTab, user, logout, simOpen, data, setSimOpen } = useApp();
  return (
    <div className="caustics min-h-screen">
      {/* Riel lateral (escritorio) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-line bg-surface/80 px-4 py-6 backdrop-blur-xl lg:flex">
        <div className="flex items-center gap-3 px-2">
          <Logo className="h-10 w-10" />
          <div>
            <div className="font-display text-xl font-extrabold leading-none">AquaSense</div>
            <div className="mt-1 text-xs text-mute">Reservas de agua en vivo</div>
          </div>
        </div>
        <nav className="mt-8 grid gap-1" aria-label="Secciones">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setTab(n.id)}
              className={cx('group flex items-center gap-3 rounded-xl px-3 py-3 text-left font-semibold transition', tab === n.id ? 'bg-ocean/10 text-ocean' : 'text-sub hover:bg-raised hover:text-ink')}
              aria-current={tab === n.id ? 'page' : undefined}>
              <n.icon size={21} className={cx('transition', tab === n.id && 'scale-110')} />
              {n.label}
              {tab === n.id && <span className="ml-auto h-2 w-2 rounded-full bg-ocean" />}
            </button>
          ))}
        </nav>
        <div className="mt-auto flex min-w-0 flex-col gap-3">
          {data.settings.simEnabled && (
            <button onClick={() => setSimOpen(!simOpen)} className={cx('flex items-center gap-3 rounded-2xl border p-3 text-left transition', simOpen ? 'border-warn bg-warn/10' : 'border-line bg-raised hover:border-warn/60')}>
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-warn/20 text-[rgb(180_83_9)] dark:text-warn"><FlaskConical size={20} /></span>
              <span>
                <span className="block font-bold leading-tight">Simulador</span>
                <span className="block text-xs text-mute">{simOpen ? 'Panel abierto' : 'Modo defensa en vivo'}</span>
              </span>
            </button>
          )}
          <div className="flex items-center gap-3 rounded-2xl px-2 py-2">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ocean/15 font-display font-bold text-ocean">{user?.name.slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold leading-tight">{user?.name}</span>
              <span className="block truncate text-xs text-mute">{user?.email}</span>
            </span>
            <button onClick={logout} className="rounded-lg p-2 text-mute hover:bg-raised hover:text-crit" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={19} /></button>
          </div>
        </div>
      </aside>

      <div className={cx('transition-[padding] duration-300 lg:pl-64', simOpen && 'xl:pr-[420px]')}>
        <header className="sticky top-0 z-20 border-b border-line/70 bg-bg/80 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 pt-3 sm:px-6 lg:hidden">
            <Logo className="h-9 w-9" />
            <span className="font-display text-xl font-extrabold">AquaSense</span>
            <span className="ml-auto" />
            <ModeChip />
            <ThemeButton className="h-10 w-10" />
            <button onClick={logout} className="grid h-10 w-10 place-items-center rounded-xl border border-line bg-surface text-sub" aria-label="Cerrar sesión"><LogOut size={18} /></button>
          </div>
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:px-6">
            <div className="min-w-0 flex-1"><TankPills /></div>
            <ViewToggle />
            <div className="hidden items-center gap-2 lg:flex"><ModeChip /><ThemeButton /></div>
          </div>
        </header>

        <main className={cx('mx-auto max-w-7xl px-4 pt-5 sm:px-6', simOpen ? 'pb-[62vh] xl:pb-12' : 'pb-32 lg:pb-12')}>{children}</main>
      </div>

      {/* Navegación inferior (móvil) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Secciones">
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => setTab(n.id)} className={cx('flex flex-col items-center gap-0.5 py-2.5 text-[0.72rem] font-semibold transition', tab === n.id ? 'text-ocean' : 'text-mute')}>
              <span className={cx('grid h-8 w-14 place-items-center rounded-full transition', tab === n.id && 'bg-ocean/12')}><n.icon size={21} /></span>
              {n.label}
            </button>
          ))}
        </div>
      </nav>

      {data.settings.simEnabled && !simOpen && (
        <button onClick={() => setSimOpen(true)} className="pop fixed bottom-24 right-4 z-30 flex items-center gap-2 rounded-full bg-ink px-4 py-3 font-semibold text-bg shadow-xl transition hover:scale-105 lg:hidden" aria-label="Abrir simulador">
          <FlaskConical size={20} /> <span className="hidden sm:inline">Simulador</span>
        </button>
      )}
    </div>
  );
}

/* ---------------- Toasts ---------------- */
const TOAST_STYLE: Record<Toast['kind'], { icon: typeof Info; cls: string }> = {
  critical: { icon: AlertTriangle, cls: 'text-crit' },
  leak: { icon: AlertTriangle, cls: 'text-warn' },
  full: { icon: CheckCircle2, cls: 'text-ok' },
  supply: { icon: Droplets, cls: 'text-ok' },
  offline: { icon: WifiOff, cls: 'text-idle' },
  reconnect: { icon: RefreshCw, cls: 'text-ocean' },
  pump: { icon: PowerOff, cls: 'text-warn' },
  info: { icon: Info, cls: 'text-ocean' },
  error: { icon: AlertTriangle, cls: 'text-crit' },
  success: { icon: CheckCircle2, cls: 'text-ok' },
};

export function Toaster() {
  const { toasts, dismissToast } = useApp();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end sm:pr-6" aria-live="polite">
      {toasts.map((t) => {
        const s = TOAST_STYLE[t.kind];
        return (
          <div key={t.id} className="toast-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border border-line bg-surface/95 p-3.5 shadow-xl backdrop-blur-xl">
            <s.icon size={22} className={cx('mt-0.5 shrink-0', s.cls)} />
            <div className="min-w-0 flex-1">
              <div className="font-bold leading-snug">{t.title}</div>
              {t.detail && <div className="text-sm text-sub">{t.detail}</div>}
            </div>
            <button onClick={() => dismissToast(t.id)} className="rounded-lg p-1 text-mute hover:text-ink" aria-label="Cerrar aviso"><X size={16} /></button>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Alarma crítica a pantalla completa ---------------- */
export function AlarmOverlay() {
  const { alarm, dismissAlarm, data, setPump, setActive, setTab, setView } = useApp();
  if (!alarm) return null;
  const tank = data.tanks.find((t) => t.id === alarm.tankId);
  const pumpOn = tank?.device.pump.on;
  return (
    <div className="alarm-bg fade-in fixed inset-0 z-[70] flex items-center justify-center p-5 text-white" role="alertdialog" aria-labelledby="alarm-title">
      <div className="pop w-full max-w-lg text-center">
        <div className="relative mx-auto mb-6 grid h-28 w-28 place-items-center">
          <span className="absolute inset-0 animate-ping rounded-full bg-white/25" />
          <span className="relative grid h-28 w-28 place-items-center rounded-full bg-white text-crit"><Waves size={54} /></span>
        </div>
        <h2 id="alarm-title" className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">{alarm.title}</h2>
        <p className="mx-auto mt-3 max-w-md text-lg text-white/90">{alarm.detail}</p>
        <div className="mt-8 grid gap-3 sm:grid-cols-2">
          {tank && pumpOn ? (
            <button onClick={() => { setPump(tank.id, { on: false, mode: 'manual' }); dismissAlarm(); }} className="btn bg-white py-4 text-lg text-crit hover:bg-white/90">
              <PowerOff size={20} /> Apagar bomba
            </button>
          ) : (
            <button onClick={() => { if (tank) { setActive(tank.id); setView('single'); setTab('inicio'); } dismissAlarm(); }} className="btn bg-white py-4 text-lg text-crit hover:bg-white/90">
              Ver tanque
            </button>
          )}
          <button onClick={dismissAlarm} className="btn border-2 border-white/70 py-4 text-lg text-white hover:bg-white/10">Entendido</button>
        </div>
      </div>
    </div>
  );
}
