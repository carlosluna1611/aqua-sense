import type { AppData, Device, Geometry, Tank, UsageProfile, ValidationRow } from '../types';
import { draftOf, generateHistory, newSim, type HistoryPlan } from './engine';
import { geometryFromCatalog, DEFAULT_OFFSET_CM } from './physics';
import { uid } from './format';

export const DEMO_EMAIL = 'demo@aquasense.app';
export const DEMO_PASS = 'demo1234';

export function newDevice(code: string, ssid: string, now: number, rssi = -60): Device {
  return {
    code, ssid, rssi,
    firmware: 'v1.2.0',
    online: true,
    lastSeen: now,
    intervalSec: 60,
    buffer: [],
    pump: { mode: 'auto', on: true },
    dividerV: 3.29,
  };
}

export function newTank(userId: string, name: string, geometry: Geometry, device: Device, now: number): Tank {
  return {
    id: uid(),
    userId,
    name,
    geometry,
    thresholds: { critical: 20, full: 90 },
    notifications: { push: true, email: false, telegram: false, sound: true },
    device,
    createdAt: now,
  };
}

const H = 3600_000;
const D = 24 * H;

/** Crea los 3 tanques de la cuenta demo con 30 días de lecturas generadas por el mismo motor físico. */
export function seedDemo(base: AppData, userId: string, now: number): AppData {
  const from = now - 30 * D;
  const specs: { name: string; geometry: Geometry; code: string; ssid: string; rssi: number; profile: UsageProfile; baseLph: number; inflow: number; plan: HistoryPlan; seed: number }[] = [
    {
      name: 'Tanque Casa Principal', geometry: geometryFromCatalog('cil-1000'), code: 'AQS-001', ssid: 'CasaLuna_2.4G', rssi: -58,
      profile: 'hogar', baseLph: 15, inflow: 14, seed: 11,
      plan: {
        startPct: 70,
        supplies: Array.from({ length: 16 }, (_, k) => now - 7 * H - k * 2 * D + ((k * 37) % 5 - 2) * 0.4 * H),
        leaks: [[now - 4 * D - 2 * H, now - 4 * D - 0.6 * H]],
        outages: [now - 9 * D + 4 * H],
      },
    },
    {
      name: 'Cisterna Reserva', geometry: geometryFromCatalog('cis-3000'), code: 'AQS-002', ssid: 'Condominio-Planta', rssi: -71,
      profile: 'condominio', baseLph: 32, inflow: 22, seed: 23,
      plan: {
        startPct: 82,
        supplies: Array.from({ length: 11 }, (_, k) => now - 40 * H - k * 3 * D),
        outages: [now - 6 * D + 2 * H, now - 2 * D + 5 * H],
      },
    },
    {
      name: 'Local Panadería', geometry: { method: 'hibrido', shape: 'cilindrico', capacityL: 1500, heightCm: 133, offsetCm: DEFAULT_OFFSET_CM },
      code: 'AQS-003', ssid: 'Panaderia_Local', rssi: -64,
      profile: 'comercio', baseLph: 38, inflow: 18, seed: 37,
      plan: {
        startPct: 60,
        supplies: Array.from({ length: 24 }, (_, k) => now - 41 * H - k * 30 * H),
        leaks: [[now - 12 * D + 2 * H, now - 12 * D + 4 * H]],
      },
    },
  ];

  const dr = draftOf(base);
  const validations: Record<string, ValidationRow[]> = { ...base.validations };
  let firstId = '';
  for (const s of specs) {
    const tank = newTank(userId, s.name, s.geometry, newDevice(s.code, s.ssid, now, s.rssi), from);
    if (!firstId) firstId = tank.id;
    const sim = newSim(tank, s.profile, s.plan.startPct, from);
    sim.baseLph = s.baseLph;
    sim.inflowLpm = s.inflow;
    sim.lastEmit = from - 600_000;
    dr.tanks.push(tank);
    dr.sim[tank.id] = sim;
    dr.readings[tank.id] = [];
    generateHistory(dr, tank, sim, s.plan, from, now, s.seed);
    if (s.code === 'AQS-001') {
      validations[tank.id] = [
        [30.0, 30.4], [45.0, 45.6], [60.0, 59.5], [75.0, 75.8], [90.0, 89.3], [105.0, 105.9], [120.0, 120.7],
      ].map(([rulerCm, sensorCm]) => ({ id: uid(), rulerCm, sensorCm }));
    }
  }
  dr.events = [...dr.events].sort((a, b) => a.t - b.t);
  return { ...dr, validations, activeTankId: firstId };
}
