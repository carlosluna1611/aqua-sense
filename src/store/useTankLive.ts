import { useMemo } from 'react';
import type { Tank } from '../types';
import { useApp } from './AppContext';
import { autonomyHours, avgConsumptionLph, bannerKind, flowLpm, lastSupply, levelState, type BannerKind, type LevelState } from '../lib/analytics';
import { capacityOf, levelFromDistance, type Level } from '../lib/physics';

export interface TankLive {
  level: Level | null;
  state: LevelState;
  cap: number;
  flow: number | null;
  avgLph: number | null;
  autonomyH: number | null;
  banner: BannerKind;
  online: boolean;
  lastSeenAgo: number;
  lastSupply: ReturnType<typeof lastSupply>;
  leak: boolean;
  filling: boolean;
}

export function isOnline(tank: Tank, now: number, simEnabled: boolean) {
  if (simEnabled) return tank.device.online;
  return now - tank.device.lastSeen < Math.max(3 * tank.device.intervalSec * 1000, 90_000);
}

/** Métricas en vivo de un tanque (memorizadas por lecturas para no recalcular cada segundo). */
export function useTankLive(tank: Tank | null): TankLive | null {
  const { data, now } = useApp();
  const rs = tank ? data.readings[tank.id] : undefined;
  const g = tank?.geometry;
  const lastT = rs?.length ? rs[rs.length - 1][0] : 0;

  const metrics = useMemo(() => {
    if (!tank || !g || !rs?.length) return null;
    const level = levelFromDistance(g, rs[rs.length - 1][1]);
    const flow = flowLpm(rs, g);
    const avgLph = avgConsumptionLph(rs, g, lastT, 48);
    return { level, flow, avgLph };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rs, g, tank?.id]);

  const events = data.events;
  const sup = useMemo(() => (tank ? lastSupply(events, tank.id) : undefined), [events, tank]);

  if (!tank) return null;
  const cap = capacityOf(tank.geometry);
  const online = isOnline(tank, now, data.settings.simEnabled);
  const leak = !!data.sim[tank.id]?.det.leak;
  if (!metrics) {
    return { level: null, state: 'normal', cap, flow: null, avgLph: null, autonomyH: null, banner: 'nodata', online, lastSeenAgo: now - tank.device.lastSeen, lastSupply: sup, leak, filling: false };
  }
  const { level, flow, avgLph } = metrics;
  const banner = bannerKind({ online, pct: level.pct, flow, avgLph, th: tank.thresholds, leakFlag: leak, cap });
  return {
    level,
    state: levelState(level.pct, tank.thresholds),
    cap,
    flow,
    avgLph,
    autonomyH: autonomyHours(level.liters, avgLph),
    banner,
    online,
    lastSeenAgo: now - tank.device.lastSeen,
    lastSupply: sup,
    leak,
    filling: banner === 'supply' || (flow !== null && flow > 1),
  };
}
