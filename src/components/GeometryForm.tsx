import { useState } from 'react';
import { Box, Cylinder, Loader2, Ruler, ScanLine, Sparkles, Zap } from 'lucide-react';
import type { Geometry, Shape } from '../types';
import { CATALOG, capacityOf, crossSectionCm2, geometryFromCatalog, geometryIssues } from '../lib/physics';
import { fmt1, fmtInt } from '../lib/format';
import { NumberField, Segmented, cx } from './ui';
import { useApp } from '../store/AppContext';
import { fetchMeasurements } from '../lib/platform';

const METHODS = [
  { v: 'catalogo' as const, tag: 'A', title: 'Catálogo comercial', sub: 'Elija su modelo con 1 clic', icon: Sparkles, badge: 'Recomendado' },
  { v: 'hibrido' as const, tag: 'B', title: 'Forma + litros', sub: 'El sensor detecta el fondo', icon: ScanLine },
  { v: 'dimensiones' as const, tag: 'C', title: 'Medidas exactas', sub: 'Cisternas hechas a medida', icon: Ruler },
];

export function ShapeIcon({ shape, className = 'h-8 w-8' }: { shape: Shape; className?: string }) {
  return shape === 'cilindrico' ? <Cylinder className={className} strokeWidth={1.7} /> : <Box className={className} strokeWidth={1.7} />;
}

export function GeometryForm({ value: g, onChange, deviceCode, idPrefix = 'geo' }: { value: Geometry; onChange: (g: Geometry) => void; deviceCode?: string; idPrefix?: string }) {
  const { data } = useApp();
  const [scan, setScan] = useState<{ busy: boolean; msg?: string; err?: boolean }>({ busy: false });
  const set = (p: Partial<Geometry>) => onChange({ ...g, ...p });
  const cap = capacityOf(g);
  const area = crossSectionCm2(g);
  const issues = geometryIssues(g);

  function switchMethod(m: Geometry['method']) {
    if (m === g.method) return;
    if (m === 'catalogo') onChange(geometryFromCatalog(g.catalogId ?? 'cil-1000', g.offsetCm));
    else if (m === 'hibrido') onChange({ method: 'hibrido', shape: g.shape, capacityL: Math.round(cap) || 1000, heightCm: g.heightCm || 105, offsetCm: g.offsetCm });
    else onChange({ method: 'dimensiones', shape: g.shape, capacityL: cap, heightCm: g.heightCm || 105, offsetCm: g.offsetCm, radiusCm: g.radiusCm ?? 55, lengthCm: g.lengthCm ?? 150, widthCm: g.widthCm ?? 140 });
  }

  async function autodetect() {
    setScan({ busy: true });
    const s = data.settings;
    try {
      let dBottom: number;
      if (!s.simEnabled && s.supabaseUrl && s.supabaseKey && deviceCode) {
        const rows = await fetchMeasurements(s.supabaseUrl, s.supabaseKey, deviceCode, new Date(Date.now() - 3600_000).toISOString());
        if (!rows.length) throw new Error(`No hay lecturas recientes de ${deviceCode}. Encienda el nodo con el tanque vacío.`);
        dBottom = Number(rows[rows.length - 1].distance_cm);
      } else {
        await new Promise((r) => setTimeout(r, 2600));
        const ref = [...CATALOG].sort((a, b) => Math.abs(a.capacityL - g.capacityL) - Math.abs(b.capacityL - g.capacityL))[0];
        dBottom = g.offsetCm + ref.heightCm * (0.97 + Math.random() * 0.06);
      }
      const H = Math.round((dBottom - g.offsetCm) * 10) / 10;
      set({ heightCm: H });
      setScan({ busy: false, msg: `Fondo detectado a ${fmt1(dBottom)} cm → H útil = ${fmt1(dBottom)} − ${g.offsetCm} = ${fmt1(H)} cm` });
    } catch (e) {
      setScan({ busy: false, err: true, msg: (e as Error).message });
    }
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-2 sm:grid-cols-3">
        {METHODS.map((m) => (
          <button key={m.v} type="button" onClick={() => switchMethod(m.v)}
            className={cx('relative flex items-start gap-3 rounded-2xl border p-3.5 text-left transition', g.method === m.v ? 'border-ocean bg-ocean/[0.07] ring-4 ring-ocean/10' : 'border-line bg-raised hover:border-ocean/40')}>
            <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl font-display text-lg font-extrabold', g.method === m.v ? 'bg-ocean text-white' : 'bg-surface text-sub ring-1 ring-line')}>{m.tag}</span>
            <span className="min-w-0">
              <span className="block font-bold leading-tight">{m.title}</span>
              <span className="block text-sm text-mute">{m.sub}</span>
            </span>
            {m.badge && <span className="chip absolute -top-2.5 right-3 bg-ok text-white">{m.badge}</span>}
          </button>
        ))}
      </div>

      {g.method === 'catalogo' && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {CATALOG.map((c) => (
            <button key={c.id} type="button" onClick={() => onChange(geometryFromCatalog(c.id, g.offsetCm))}
              className={cx('flex flex-col gap-1 rounded-2xl border p-3.5 text-left transition', g.catalogId === c.id ? 'border-ocean bg-ocean/[0.07] ring-4 ring-ocean/10' : 'border-line bg-surface hover:border-ocean/40')}>
              <ShapeIcon shape={c.shape} className={cx('h-7 w-7', g.catalogId === c.id ? 'text-ocean' : 'text-mute')} />
              <span className="font-bold leading-tight">{c.name}</span>
              <span className="tnum font-mono text-xs text-mute">
                {c.shape === 'cilindrico' ? `Ø${c.diameterCm} × ${c.heightCm} cm` : `${c.lengthCm}×${c.widthCm}×${c.heightCm} cm`}
              </span>
              <span className="text-xs text-sub">{c.note}</span>
            </button>
          ))}
        </div>
      )}

      {g.method !== 'catalogo' && (
        <div className="grid gap-4">
          <div>
            <span className="label">Forma del tanque</span>
            <Segmented value={g.shape} onChange={(shape) => set({ shape })} options={[
              { value: 'cilindrico', label: <span className="inline-flex items-center gap-2"><Cylinder size={18} /> Cilíndrico</span> },
              { value: 'rectangular', label: <span className="inline-flex items-center gap-2"><Box size={18} /> Rectangular</span> },
            ]} />
          </div>

          {g.method === 'hibrido' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField id={`${idPrefix}-cap`} label="Capacidad total" suffix="L" value={g.capacityL} onChange={(capacityL) => set({ capacityL })} min={50} step={50} />
              <div>
                <NumberField id={`${idPrefix}-h`} label="Altura útil (H)" suffix="cm" value={g.heightCm} onChange={(heightCm) => set({ heightCm })} min={10} step={0.5} />
              </div>
              <div className="sm:col-span-2">
                <button type="button" onClick={autodetect} disabled={scan.busy} className="btn-ghost w-full justify-start py-3">
                  {scan.busy ? <Loader2 size={20} className="spin text-ocean" /> : <ScanLine size={20} className="text-ocean" />}
                  {scan.busy ? 'Midiendo distancia al fondo con el JSN-SR04T…' : 'Autodetectar fondo con sensor'}
                  <span className="ml-auto hidden text-sm font-normal text-mute sm:inline">con el tanque vacío</span>
                </button>
                {scan.busy && <div className="shimmer mt-2 h-1.5 rounded-full bg-line" />}
                {scan.msg && <p className={cx('mt-2 rounded-xl px-3 py-2 font-mono text-sm', scan.err ? 'bg-crit/10 text-crit' : 'bg-ok/10 text-[rgb(4_120_87)] dark:text-ok')}>{scan.msg}</p>}
              </div>
            </div>
          )}

          {g.method === 'dimensiones' && (
            <div className="grid gap-4 sm:grid-cols-3">
              {g.shape === 'cilindrico' ? (
                <NumberField id={`${idPrefix}-r`} label="Radio interno (r)" suffix="cm" value={g.radiusCm} onChange={(radiusCm) => set({ radiusCm })} min={5} step={0.5} />
              ) : (
                <>
                  <NumberField id={`${idPrefix}-l`} label="Largo (L)" suffix="cm" value={g.lengthCm} onChange={(lengthCm) => set({ lengthCm })} min={5} />
                  <NumberField id={`${idPrefix}-a`} label="Ancho (A)" suffix="cm" value={g.widthCm} onChange={(widthCm) => set({ widthCm })} min={5} />
                </>
              )}
              <NumberField id={`${idPrefix}-h2`} label="Altura útil (H)" suffix="cm" value={g.heightCm} onChange={(heightCm) => set({ heightCm })} min={10} step={0.5} />
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 rounded-2xl border border-dashed border-line bg-raised/60 p-4 sm:grid-cols-[1fr_1.2fr]">
        <NumberField id={`${idPrefix}-off`} label="Offset del soporte 3D" suffix="cm" value={g.offsetCm} onChange={(offsetCm) => set({ offsetCm })} min={0} step={0.5}
          hint="Distancia del sensor al nivel máximo. Cubre la zona ciega de 20–25 cm del JSN-SR04T." />
        <div className="rounded-xl bg-surface p-3.5 ring-1 ring-line">
          <div className="eyebrow mb-2 flex items-center gap-1.5"><Zap size={13} /> Cálculo que hará la app</div>
          <div className="space-y-1 font-mono text-[0.8rem] leading-relaxed text-sub">
            <div>h<sub>agua</sub> = {fmt1(g.heightCm || 0)} − (d − {fmt1(g.offsetCm || 0)})</div>
            {g.method === 'dimensiones' ? (
              <div>V = {g.shape === 'cilindrico' ? `π·${fmt1(g.radiusCm ?? 0)}²·h / 1000` : `${fmtInt(g.lengthCm ?? 0)}·${fmtInt(g.widthCm ?? 0)}·h / 1000`}</div>
            ) : (
              <div>Litros = {fmtInt(g.capacityL || 0)} × h / {fmt1(g.heightCm || 0)}</div>
            )}
            <div className="text-mute">Área despejada A = V/H = {fmtInt(area)} cm²{g.shape === 'cilindrico' && area > 0 ? ` (Ø ≈ ${fmtInt(2 * Math.sqrt(area / Math.PI))} cm)` : ''}</div>
          </div>
          <div className="mt-2.5 flex items-baseline justify-between border-t border-line pt-2.5">
            <span className="text-sm font-semibold text-sub">Capacidad útil</span>
            <span className="tnum font-display text-2xl font-extrabold text-ocean">{fmtInt(cap || 0)} L</span>
          </div>
        </div>
      </div>

      {issues.length > 0 && (
        <ul className="grid gap-1.5">
          {issues.map((i) => <li key={i} className="rounded-xl bg-warn/12 px-3 py-2 text-sm font-semibold text-[rgb(146_64_14)] dark:text-warn">{i}</li>)}
        </ul>
      )}
    </div>
  );
}
