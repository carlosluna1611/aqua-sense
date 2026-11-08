import type { Geometry, Shape } from '../types';

/** Catálogo de tanques comerciales comunes (medidas útiles aproximadas). */
export interface CatalogItem {
  id: string;
  name: string;
  shape: Shape;
  capacityL: number;
  heightCm: number;
  diameterCm?: number;
  lengthCm?: number;
  widthCm?: number;
  note: string;
}

export const CATALOG: CatalogItem[] = [
  { id: 'cil-500', name: 'Cilíndrico 500 L', shape: 'cilindrico', capacityL: 500, heightCm: 100, diameterCm: 80, note: 'Apartamentos pequeños' },
  { id: 'cil-1000', name: 'Cilíndrico 1,000 L', shape: 'cilindrico', capacityL: 1000, heightCm: 105, diameterCm: 110, note: 'El más común en casas' },
  { id: 'cil-1500', name: 'Cilíndrico 1,500 L', shape: 'cilindrico', capacityL: 1500, heightCm: 133, diameterCm: 120, note: 'Casas grandes y locales' },
  { id: 'cil-2000', name: 'Cilíndrico 2,000 L', shape: 'cilindrico', capacityL: 2000, heightCm: 130, diameterCm: 140, note: 'Comercios y quintas' },
  { id: 'cis-3000', name: 'Cisterna 3,000 L', shape: 'rectangular', capacityL: 3000, heightCm: 143, lengthCm: 150, widthCm: 140, note: 'Reserva subterránea' },
  { id: 'cis-5000', name: 'Cisterna 5,000 L', shape: 'rectangular', capacityL: 5000, heightCm: 147, lengthCm: 200, widthCm: 170, note: 'Edificios y condominios' },
];

export const DEFAULT_OFFSET_CM = 25;
export const SENSOR_MIN_CM = 25;   // zona ciega del JSN-SR04T
export const SENSOR_MAX_CM = 450;  // alcance máximo

export function geometryFromCatalog(id: string, offsetCm = DEFAULT_OFFSET_CM): Geometry {
  const c = CATALOG.find((x) => x.id === id) ?? CATALOG[1];
  return {
    method: 'catalogo',
    catalogId: c.id,
    shape: c.shape,
    capacityL: c.capacityL,
    heightCm: c.heightCm,
    offsetCm,
    radiusCm: c.diameterCm ? c.diameterCm / 2 : undefined,
    lengthCm: c.lengthCm,
    widthCm: c.widthCm,
  };
}

/** Volumen total a partir de la geometría (Método C calcula; A y B usan la capacidad declarada). */
export function capacityOf(g: Geometry): number {
  if (g.method === 'dimensiones') {
    if (g.shape === 'cilindrico') return (Math.PI * (g.radiusCm ?? 0) ** 2 * g.heightCm) / 1000;
    return ((g.lengthCm ?? 0) * (g.widthCm ?? 0) * g.heightCm) / 1000;
  }
  return g.capacityL;
}

/** Área transversal despejada (cm²) — Método B: A = V / H, sin pedir radio ni ancho. */
export function crossSectionCm2(g: Geometry): number {
  return g.heightCm > 0 ? (capacityOf(g) * 1000) / g.heightCm : 0;
}

/** Distancia que leería el sensor con el tanque vacío (hasta el fondo). */
export function bottomDistance(g: Geometry): number {
  return g.offsetCm + g.heightCm;
}

export interface Level {
  distanceCm: number;
  hWaterCm: number;
  pct: number;
  liters: number;
}

/**
 * h_agua = H_util − (d_sensor − Offset)
 * %      = h_agua / H_util × 100
 * Litros = Método C: π·r²·h / 1000  ó  L·A·h / 1000 ;  Métodos A/B: Capacidad × h / H
 */
export function levelFromDistance(g: Geometry, distanceCm: number): Level {
  const H = Math.max(1, g.heightCm);
  const raw = H - (distanceCm - g.offsetCm);
  const h = Math.min(H, Math.max(0, raw));
  let liters: number;
  if (g.method === 'dimensiones') {
    liters = g.shape === 'cilindrico'
      ? (Math.PI * (g.radiusCm ?? 0) ** 2 * h) / 1000
      : ((g.lengthCm ?? 0) * (g.widthCm ?? 0) * h) / 1000;
  } else {
    liters = g.capacityL * (h / H);
  }
  return { distanceCm, hWaterCm: h, pct: (h / H) * 100, liters };
}

export function distanceFromLiters(g: Geometry, liters: number): number {
  const cap = capacityOf(g);
  const frac = cap > 0 ? Math.min(1, Math.max(0, liters / cap)) : 0;
  return g.offsetCm + g.heightCm * (1 - frac);
}

export function distanceFromPct(g: Geometry, pct: number): number {
  return g.offsetCm + g.heightCm * (1 - Math.min(100, Math.max(0, pct)) / 100);
}

/** Validaciones de configuración física con mensajes claros. */
export function geometryIssues(g: Geometry): string[] {
  const issues: string[] = [];
  if (!(g.heightCm > 0)) issues.push('La altura útil debe ser mayor a 0 cm.');
  if (g.offsetCm < SENSOR_MIN_CM - 5) issues.push(`El offset (${g.offsetCm} cm) queda dentro de la zona ciega del JSN-SR04T (20–25 cm). Eleve el soporte.`);
  if (g.offsetCm + g.heightCm > SENSOR_MAX_CM) issues.push(`Offset + altura (${g.offsetCm + g.heightCm} cm) supera el alcance del sensor (450 cm).`);
  if (g.method !== 'dimensiones' && !(g.capacityL > 0)) issues.push('Indique la capacidad total en litros.');
  if (g.method === 'dimensiones') {
    if (g.shape === 'cilindrico' && !(g.radiusCm! > 0)) issues.push('Indique el radio interno en cm.');
    if (g.shape === 'rectangular' && (!(g.lengthCm! > 0) || !(g.widthCm! > 0))) issues.push('Indique largo y ancho internos en cm.');
  }
  return issues;
}
