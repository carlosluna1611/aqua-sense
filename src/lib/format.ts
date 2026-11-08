const nf0 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const fmtInt = (n: number) => nf0.format(Math.round(n));
export const fmt1 = (n: number) => nf1.format(n);
export const fmtL = (n: number) => `${nf0.format(Math.round(n))} L`;

export function fmtFlow(lpm: number | null): { value: string; unit: string } {
  if (lpm === null || !isFinite(lpm)) return { value: '—', unit: '' };
  const a = Math.abs(lpm);
  const sign = lpm > 0.05 ? '+' : lpm < -0.05 ? '−' : '';
  if (a >= 1) return { value: `${sign}${fmt1(a)}`, unit: 'L/min' };
  return { value: `${sign}${fmtInt(a * 60)}`, unit: 'L/h' };
}

export function fmtDuration(hours: number | null): string {
  if (hours === null || !isFinite(hours)) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.floor(hours)} h ${Math.round((hours % 1) * 60)} min`;
  const d = Math.floor(hours / 24);
  return `${d} días ${Math.round(hours - d * 24)} h`;
}

export function fmtAgo(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `hace ${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 48) return `hace ${h} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
  return `hace ${Math.floor(h / 24)} días`;
}

export const fmtTime = (t: number) => new Date(t).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
export const fmtDate = (t: number) => new Date(t).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' });
export const fmtDateTime = (t: number) =>
  new Date(t).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
