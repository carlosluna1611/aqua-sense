export type AccountType = 'hogar' | 'comercio' | 'condominio';
export type Shape = 'cilindrico' | 'rectangular';
export type ConfigMethod = 'catalogo' | 'hibrido' | 'dimensiones';
export type ThemePref = 'light' | 'dark' | 'system';

export interface User {
  id: string;
  name: string;
  email: string;
  passHash: string;
  accountType: AccountType;
  createdAt: number;
  isDemo?: boolean;
}

export interface Geometry {
  method: ConfigMethod;
  shape: Shape;
  capacityL: number;   // capacidad total (L)
  heightCm: number;    // H_util: altura útil del agua
  offsetCm: number;    // offset del soporte 3D / zona ciega
  radiusCm?: number;   // método C cilíndrico
  lengthCm?: number;   // método C rectangular
  widthCm?: number;    // método C rectangular
  catalogId?: string;  // método A
}

export interface Thresholds { critical: number; full: number; }
export interface Notifications { push: boolean; email: boolean; telegram: boolean; sound: boolean; }

export type PumpMode = 'auto' | 'manual';
export interface Pump { mode: PumpMode; on: boolean; }

export interface Device {
  code: string;
  ssid: string;
  rssi: number;
  firmware: string;
  online: boolean;
  lastSeen: number;
  intervalSec: number;
  buffer: Reading[];   // lecturas en cola en flash (sin internet)
  pump: Pump;
  dividerV: number;
  rebootingUntil?: number;
}

export interface Tank {
  id: string;
  userId: string;
  name: string;
  geometry: Geometry;
  thresholds: Thresholds;
  notifications: Notifications;
  device: Device;
  createdAt: number;
}

/** Lectura cruda compacta: [timestamp ms, distancia medida por el JSN-SR04T en cm] */
export type Reading = [number, number];

export type EventType = 'supply' | 'critical' | 'leak' | 'reconnect' | 'full' | 'pump' | 'test' | 'config' | 'offline';
export interface TankEvent {
  id: string;
  tankId: string;
  t: number;
  type: EventType;
  title: string;
  detail: string;
  liters?: number;
}

export interface ValidationRow { id: string; rulerCm: number; sensorCm: number; }

export type Scenario = 'normal' | 'supply' | 'leak' | 'critical' | 'hold';
export type UsageProfile = AccountType;

/** Estado de ejecución por tanque: física del simulador + banderas del detector de eventos. */
export interface SimTank {
  levelL: number;
  scenario: Scenario;
  profile: UsageProfile;
  baseLph: number;      // consumo promedio (L/h)
  inflowLpm: number;    // caudal de la red cuando llega el agua (L/min)
  lastEmit: number;
  wifiDownUntil?: number;  // reloj real (ms)
  pumpAutoOff?: boolean;
  det: {
    critical: boolean;
    full: boolean;
    leak: boolean;
    leakSince?: number;
    supplyActive: boolean;
    supplyEventId?: string;
    supplyStartL?: number;
  };
}

export interface Settings {
  theme: ThemePref;
  largeText: boolean;
  simEnabled: boolean;
  simSpeed: number;
  supabaseUrl: string;
  supabaseKey: string;
}

export type ViewMode = 'single' | 'grid';
export type Tab = 'inicio' | 'historial' | 'eventos' | 'dispositivo' | 'laboratorio';

export interface AppData {
  version: 1;
  users: User[];
  sessionUserId: string | null;
  tanks: Tank[];
  readings: Record<string, Reading[]>;
  events: TankEvent[];
  validations: Record<string, ValidationRow[]>;
  sim: Record<string, SimTank>;
  clockOffset: number;
  settings: Settings;
  activeTankId: string | null;
}
