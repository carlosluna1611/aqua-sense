import type { Geometry, Reading, Tank, TankEvent, Thresholds } from '../types';
import { capacityOf, levelFromDistance } from './physics';

export type LevelState = 'crit' | 'warn' | 'normal' | 'ok';

export function levelState(pct: number, th: Thresholds): LevelState {
  if (pct <= th.critical) return 'crit';
  if (pct <= 40) return 'warn';
  if (pct > 75) return 'ok';
  return 'normal';
}

export const STATE_COLOR: Record<LevelState, string> = {
  crit: 'var(--crit)',
  warn: 'var(--warn)',
  normal: 'var(--ocean)',
  ok: 'var(--ok)',
};
export const STATE_LABEL: Record<LevelState, string> = {
  crit: 'Crítico',
  warn: 'Precaución',
  normal: 'Normal',
  ok: 'Óptimo',
};

export const lastReading = (rs: Reading[] | undefined): Reading | undefined => (rs && rs.length ? rs[rs.length - 1] : undefined);

/** Busca el primer índice con t >= desde (binaria; las lecturas están ordenadas). */
export function indexFrom(rs: Reading[], from: number): number {
  let lo = 0, hi = rs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rs[mid][0] < from) lo = mid + 1; else hi = mid;
  }
  return lo;
}

export function sliceSince(rs: Reading[], from: number): Reading[] {
  return rs.slice(indexFrom(rs, from));
}

/** Promedia lecturas en cubetas de tiempo (reduce ruido del ultrasonido). */
export function bucketize(rs: Reading[], ms: number): Reading[] {
  const out: Reading[] = [];
  let key = -1, sumT = 0, sumD = 0, n = 0;
  for (const [t, d] of rs) {
    const k = Math.floor(t / ms);
    if (k !== key && n) { out.push([sumT / n, sumD / n]); sumT = sumD = n = 0; }
    key = k; sumT += t; sumD += d; n++;
  }
  if (n) out.push([sumT / n, sumD / n]);
  return out;
}

/**
 * Flujo inferido por software ΔV/Δt (L/min): regresión lineal de los litros
 * en la ventana reciente — sin caudalímetro físico.
 */
export function flowLpm(rs: Reading[], g: Geometry, windowMin = 12): number | null {
  if (rs.length < 3) return null;
  const lastT = rs[rs.length - 1][0];
  let pts = sliceSince(rs, lastT - windowMin * 60_000);
  if (pts.length < 3) pts = rs.slice(-4);
  if (pts.length < 3) return null;
  const t0 = pts[0][0];
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [t, d] of pts) {
    const x = (t - t0) / 60_000;
    const y = levelFromDistance(g, d).liters;
    sx += x; sy += y; sxx += x * x; sxy += x * y;
  }
  const n = pts.length;
  const den = n * sxx - sx * sx;
  if (Math.abs(den) < 1e-9) return null;
  return (n * sxy - sx * sy) / den;
}

/** Consumo promedio (L/h) sumando sólo los descensos en las últimas `hours` horas. */
export function avgConsumptionLph(rs: Reading[], g: Geometry, now: number, hours = 48): number | null {
  const from = now - hours * 3600_000;
  const pts = bucketize(sliceSince(rs, from), 10 * 60_000);
  if (pts.length < 4) return null;
  const dead = capacityOf(g) * 0.0012;
  let used = 0;
  for (let i = 1; i < pts.length; i++) {
    const drop = levelFromDistance(g, pts[i - 1][1]).liters - levelFromDistance(g, pts[i][1]).liters;
    if (drop > dead) used += drop;
  }
  const spanH = (pts[pts.length - 1][0] - pts[0][0]) / 3600_000;
  if (spanH < 0.75) return null;
  return used / spanH;
}

export function autonomyHours(liters: number, lph: number | null): number | null {
  if (!lph || lph < 0.5) return null;
  return liters / lph;
}

export interface DayUse { key: string; label: string; liters: number; t: number }

export function dailyConsumption(rs: Reading[], g: Geometry, now: number, days: number): DayUse[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const pts = bucketize(sliceSince(rs, start.getTime()), 10 * 60_000);
  const dead = capacityOf(g) * 0.0012;
  const map = new Map<string, DayUse>();
  for (let i = 0; i < days; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = d.toDateString();
    map.set(key, { key, t: d.getTime(), liters: 0, label: d.toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric' }) });
  }
  for (let i = 1; i < pts.length; i++) {
    const drop = levelFromDistance(g, pts[i - 1][1]).liters - levelFromDistance(g, pts[i][1]).liters;
    if (drop > dead) {
      const e = map.get(new Date(pts[i][0]).toDateString());
      if (e) e.liters += drop;
    }
  }
  return [...map.values()];
}

/** Consumo por cubetas fijas (p. ej. por hora) desde `from`. */
export function consumptionBuckets(rs: Reading[], g: Geometry, from: number, bucketMs: number, n: number): { t: number; liters: number }[] {
  const out = Array.from({ length: n }, (_, i) => ({ t: from + i * bucketMs, liters: 0 }));
  const pts = bucketize(sliceSince(rs, from), Math.min(bucketMs, 10 * 60_000));
  const dead = capacityOf(g) * 0.0012;
  for (let i = 1; i < pts.length; i++) {
    const drop = levelFromDistance(g, pts[i - 1][1]).liters - levelFromDistance(g, pts[i][1]).liters;
    const k = Math.floor((pts[i][0] - from) / bucketMs);
    if (drop > dead && k >= 0 && k < n) out[k].liters += drop;
  }
  return out;
}

/** Reduce una serie a ~maxPoints conservando mínimos y máximos por cubeta. */
export function downsample(rs: Reading[], maxPoints: number): Reading[] {
  if (rs.length <= maxPoints) return rs;
  const span = rs[rs.length - 1][0] - rs[0][0];
  return bucketize(rs, Math.max(1, span / maxPoints));
}

export type BannerKind = 'offline' | 'critical' | 'supply' | 'anomaly' | 'normal' | 'nodata';

export function bannerKind(opts: { online: boolean; pct: number | null; flow: number | null; avgLph: number | null; th: Thresholds; leakFlag: boolean; cap: number }): BannerKind {
  const { online, pct, flow, th, leakFlag } = opts;
  if (pct === null) return 'nodata';
  if (!online) return 'offline';
  if (pct <= th.critical) return 'critical';
  if (flow !== null && flow >= supplyThreshold(opts.cap)) return 'supply';
  if (leakFlag || (flow !== null && flow <= -anomalyThreshold(opts.avgLph, opts.cap))) return 'anomaly';
  return 'normal';
}

export const supplyThreshold = (cap: number) => Math.max(1.5, cap * 0.0015);
export const anomalyThreshold = (avgLph: number | null, cap: number) =>
  Math.max(((avgLph ?? cap * 0.03) / 60) * 3.5, cap * 0.0018, 1.2);

/** Último evento de suministro de un tanque. */
export function lastSupply(events: TankEvent[], tankId: string): TankEvent | undefined {
  for (let i = events.length - 1; i >= 0; i--) if (events[i].tankId === tankId && events[i].type === 'supply') return events[i];
  return undefined;
}

export function rangeStats(rs: Reading[], g: Geometry) {
  if (!rs.length) return null;
  let min = Infinity, max = -Infinity, minT = 0, maxT = 0;
  for (const [t, d] of rs) {
    const p = levelFromDistance(g, d).pct;
    if (p < min) { min = p; minT = t; }
    if (p > max) { max = p; maxT = t; }
  }
  const pts = bucketize(rs, 10 * 60_000);
  const dead = capacityOf(g) * 0.0012;
  let used = 0, gained = 0;
  for (let i = 1; i < pts.length; i++) {
    const delta = levelFromDistance(g, pts[i][1]).liters - levelFromDistance(g, pts[i - 1][1]).liters;
    if (delta < -dead) used -= delta; else if (delta > dead) gained += delta;
  }
  return { min, max, minT, maxT, used, gained };
}

export function tankSnapshot(tank: Tank, rs: Reading[] | undefined) {
  const r = lastReading(rs);
  if (!r) return null;
  const lv = levelFromDistance(tank.geometry, r[1]);
  return { ...lv, t: r[0], state: levelState(lv.pct, tank.thresholds) };
}

export function toCSV(tank: Tank, rs: Reading[]): string {
  const g = tank.geometry;
  const head = ['timestamp_iso', 'device_code', 'distance_cm', 'h_agua_cm', 'nivel_pct', 'litros', 'capacidad_l'];
  const lines = rs.map(([t, d]) => {
    const lv = levelFromDistance(g, d);
    return [new Date(t).toISOString(), tank.device.code, d.toFixed(1), lv.hWaterCm.toFixed(1), lv.pct.toFixed(1), lv.liters.toFixed(1), capacityOf(g).toFixed(0)].join(',');
  });
  return [head.join(','), ...lines].join('\n');
}

export function downloadText(filename: string, text: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿' + text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
