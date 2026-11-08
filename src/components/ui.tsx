import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { LevelState } from '../lib/analytics';
import { STATE_LABEL } from '../lib/analytics';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

export const STATE_TEXT: Record<LevelState, string> = { crit: 'text-crit', warn: 'text-warn', normal: 'text-ocean', ok: 'text-ok' };
export const STATE_BG: Record<LevelState, string> = { crit: 'bg-crit', warn: 'bg-warn', normal: 'bg-ocean', ok: 'bg-ok' };
export const STATE_RING: Record<LevelState, string> = { crit: '239 68 68', warn: '245 158 11', normal: '14 165 233', ok: '16 185 129' };

export function StateDot({ state, live = false, className }: { state: LevelState | 'off'; live?: boolean; className?: string }) {
  const bg = state === 'off' ? 'bg-idle' : STATE_BG[state];
  return (
    <span
      className={cx('inline-block h-2.5 w-2.5 shrink-0 rounded-full', bg, live && state !== 'off' && 'live-dot', className)}
      style={{ ['--ring' as string]: state === 'off' ? '148 163 184' : STATE_RING[state] }}
      aria-hidden
    />
  );
}

export function StateChip({ state }: { state: LevelState }) {
  const tone = { crit: 'bg-crit/12 text-crit', warn: 'bg-warn/15 text-[rgb(180_83_9)] dark:text-warn', normal: 'bg-ocean/12 text-ocean', ok: 'bg-ok/12 text-[rgb(4_120_87)] dark:text-ok' }[state];
  return (
    <span className={cx('chip', tone)}>
      <StateDot state={state} /> {STATE_LABEL[state]}
    </span>
  );
}

export function Switch({ checked, onChange, label, id, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: string; id?: string; disabled?: boolean }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-8 w-14 shrink-0 rounded-full border transition-colors duration-200 disabled:opacity-50', checked ? 'border-ocean bg-ocean' : 'border-line bg-raised')}
    >
      <span className={cx('absolute top-1 h-[22px] w-[22px] rounded-full bg-white shadow transition-all duration-200', checked ? 'left-[27px]' : 'left-1')} />
    </button>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange, size = 'md', className }: {
  options: { value: T; label: ReactNode; hint?: string }[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md'; className?: string;
}) {
  return (
    <div className={cx('inline-flex rounded-xl border border-line bg-raised p-1', className)} role="tablist">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cx(
            'flex-1 whitespace-nowrap rounded-lg font-semibold transition-all',
            size === 'sm' ? 'px-2.5 py-1 text-sm' : 'px-3.5 py-2 text-[0.95rem]',
            value === o.value ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-mute hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide, footer, closable = true }: {
  open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; wide?: boolean; footer?: ReactNode; closable?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && closable) onClose(); };
    window.addEventListener('keydown', h);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = prev; };
  }, [open, onClose, closable]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div className="fade-in absolute inset-0 bg-[rgb(2_10_18/0.55)] backdrop-blur-sm" onClick={closable ? onClose : undefined} />
      <div className={cx('slide-up sm:rise relative flex max-h-[94vh] w-full flex-col rounded-t-3xl border border-line bg-surface shadow-2xl sm:rounded-3xl', wide ? 'sm:max-w-4xl' : 'sm:max-w-lg')}>
        {(title || closable) && (
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-7">
            <div className="min-w-0 font-display text-xl font-bold">{title}</div>
            {closable && (
              <button onClick={onClose} className="rounded-full p-2 text-mute hover:bg-raised hover:text-ink" aria-label="Cerrar">
                <X size={22} />
              </button>
            )}
          </div>
        )}
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">{children}</div>
        {footer && <div className="border-t border-line px-5 py-4 sm:px-7">{footer}</div>}
      </div>
    </div>
  );
}

export function SectionTitle({ eyebrow, title, action, className }: { eyebrow?: string; title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cx('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
        <h2 className="font-display text-2xl font-bold leading-tight sm:text-[1.75rem]">{title}</h2>
      </div>
      {action}
    </div>
  );
}

export function SignalBars({ rssi, online = true }: { rssi: number; online?: boolean }) {
  const lvl = !online ? 0 : rssi >= -55 ? 4 : rssi >= -65 ? 3 : rssi >= -75 ? 2 : 1;
  return (
    <span className="inline-flex items-end gap-[3px]" aria-label={`Señal ${rssi} dBm`}>
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={cx('w-[5px] rounded-sm transition-colors', i <= lvl ? (lvl <= 1 ? 'bg-warn' : 'bg-ok') : 'bg-line')} style={{ height: 5 + i * 4 }} />
      ))}
    </span>
  );
}

export function NumberField({ id, label, value, onChange, suffix, min, step = 1, hint }: {
  id: string; label: string; value: number | undefined; onChange: (n: number) => void; suffix?: string; min?: number; step?: number; hint?: string;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="label">{label}</span>
      <div className="relative">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          className="input tnum pr-14 text-lg font-semibold"
          value={value ?? ''}
          min={min}
          step={step}
          onChange={(e) => onChange(e.target.value === '' ? NaN : Number(e.target.value))}
        />
        {suffix && <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-semibold text-mute">{suffix}</span>}
      </div>
      {hint && <span className="mt-1 block text-sm text-mute">{hint}</span>}
    </label>
  );
}
