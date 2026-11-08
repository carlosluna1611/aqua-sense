import { useId, useMemo } from 'react';
import type { Shape } from '../types';
import type { LevelState } from '../lib/analytics';
import { cx } from './ui';

const STATE_VAR: Record<LevelState | 'off', string> = { ok: '--ok', normal: '--ocean-soft', warn: '--warn', crit: '--crit', off: '--idle' };

function wavePath(amp: number, wl = 70, width = 560, depth = 520) {
  let d = `M0 0 Q${wl / 4} ${-amp} ${wl / 2} 0`;
  for (let x = wl; x <= width; x += wl / 2) d += ` T${x} 0`;
  return `${d} L${width} ${depth} L0 ${depth} Z`;
}

const BUBBLES = [
  { x: 0.22, r: 3, delay: 0 }, { x: 0.48, r: 2.2, delay: 0.7 }, { x: 0.71, r: 3.4, delay: 1.3 },
  { x: 0.35, r: 1.8, delay: 1.9 }, { x: 0.6, r: 2.6, delay: 0.35 }, { x: 0.83, r: 2, delay: 2.2 },
];

export interface TankVisualProps {
  shape: Shape;
  pct: number;
  state: LevelState;
  heightCm: number;
  offsetCm: number;
  distanceCm?: number;
  criticalPct?: number;
  fullPct?: number;
  online?: boolean;
  filling?: boolean;
  draining?: boolean;
  burst?: boolean;
  compact?: boolean;
  className?: string;
}

/** Tanque virtual: dibujo cilíndrico o rectangular, olas animadas, regla limnimétrica y pulso del JSN-SR04T. */
export function TankVisual(p: TankVisualProps) {
  const uid = useId().replace(/:/g, '');
  const W = 280, Hh = 360;
  const isCyl = p.shape === 'cilindrico';
  const x0 = isCyl ? 52 : 46, x1 = isCyl ? 208 : 196;
  const depth = isCyl ? 0 : 18;
  const ry = isCyl ? 14 : 0;
  const topY = 92, botY = 330;
  const sensorFace = topY - 4;
  const fullY = topY + 30;
  const pct = Math.max(0, Math.min(100, p.pct));
  const waterY = botY - (pct / 100) * (botY - fullY);
  const color = p.online === false ? STATE_VAR.off : STATE_VAR[p.state];
  const cxs = (x0 + x1) / 2;
  const showDetail = !p.compact;

  const ticks = useMemo(() => {
    const H = p.heightCm;
    const step = [5, 10, 20, 25, 50, 100].find((s) => H / s <= 7) ?? 100;
    const out: { y: number; label: string; major: boolean }[] = [];
    for (let h = 0; h <= H + 0.01; h += step / 2) {
      out.push({ y: botY - (h / H) * (botY - fullY), label: `${Math.round(h)}`, major: Math.round(h / (step / 2)) % 2 === 0 });
    }
    return out;
  }, [p.heightCm]);

  const bodyPath = isCyl
    ? `M${x0} ${topY} L${x0} ${botY} A${(x1 - x0) / 2} ${ry} 0 0 0 ${x1} ${botY} L${x1} ${topY} Z`
    : `M${x0} ${topY} L${x0} ${botY} L${x1} ${botY} L${x1} ${topY} Z`;
  const sidePath = `M${x1} ${topY} L${x1 + depth} ${topY - depth * 0.7} L${x1 + depth} ${botY - depth * 0.7} L${x1} ${botY} Z`;
  const topFace = `M${x0} ${topY} L${x0 + depth} ${topY - depth * 0.7} L${x1 + depth} ${topY - depth * 0.7} L${x1} ${topY} Z`;
  const rulerX = x1 + depth + 16;
  const lineY = (v?: number) => (v === undefined ? null : botY - (v / 100) * (botY - fullY));
  const critY = lineY(p.criticalPct);
  const fullLineY = lineY(p.fullPct);
  const travel = Math.max(10, waterY - sensorFace - 8);

  return (
    <svg
      viewBox={`0 0 ${W} ${Hh}`}
      className={cx('block h-auto w-full select-none', p.filling && 'wave-fast', p.online === false && 'opacity-80', p.className)}
      role="img"
      aria-label={`Tanque ${isCyl ? 'cilíndrico' : 'rectangular'} al ${pct.toFixed(0)}%`}
    >
      <defs>
        <clipPath id={`in-${uid}`}><path d={bodyPath} /></clipPath>
        <clipPath id={`side-${uid}`}><path d={sidePath} /></clipPath>
        <linearGradient id={`wg-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" style={{ stopColor: `rgb(var(${color}))`, stopOpacity: 0.78 }} />
          <stop offset="1" style={{ stopColor: `rgb(var(${color}))`, stopOpacity: 1 }} />
        </linearGradient>
        <linearGradient id={`shade-${uid}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#000" stopOpacity="0.16" />
          <stop offset="0.18" stopColor="#fff" stopOpacity="0.16" />
          <stop offset="0.32" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.8" stopColor="#000" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000" stopOpacity="0.22" />
        </linearGradient>
        <pattern id={`hatch-${uid}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="7" style={{ stroke: 'rgb(var(--mute))' }} strokeWidth="1.2" strokeOpacity="0.35" />
        </pattern>
      </defs>

      {/* Cuerpo del tanque (vidrio) */}
      {!isCyl && <path d={sidePath} style={{ fill: 'rgb(var(--raised))', stroke: 'rgb(var(--line))' }} strokeWidth="2" />}
      <path d={bodyPath} style={{ fill: 'rgb(var(--raised))' }} />

      {/* Zona ciega */}
      <rect x={x0} y={topY} width={x1 - x0} height={fullY - topY} fill={`url(#hatch-${uid})`} clipPath={`url(#in-${uid})`} />

      {/* Agua */}
      <g clipPath={`url(#in-${uid})`}>
        <g style={{ transform: `translateY(${waterY}px)`, transition: 'transform 1.4s cubic-bezier(.3,.7,.2,1)' }}>
          <g className="wave-b" style={{ transformBox: 'fill-box' }}>
            <path d={wavePath(5.5)} fill={`url(#wg-${uid})`} opacity="0.5" transform="translate(0,-3)" />
          </g>
          <g className="wave-a" style={{ transformBox: 'fill-box' }}>
            <path d={wavePath(4)} fill={`url(#wg-${uid})`} />
          </g>
        </g>
        {p.filling && pct > 3 && BUBBLES.map((b, i) => (
          <circle key={i} className="bubble" cx={x0 + (x1 - x0) * b.x} cy={botY - 6} r={b.r} fill="#fff" fillOpacity="0.55" style={{ animationDelay: `${b.delay}s` }} />
        ))}
        <rect x={x0} y={topY - 20} width={x1 - x0} height={botY - topY + 40} fill={`url(#shade-${uid})`} />
      </g>
      {!isCyl && (
        <g clipPath={`url(#side-${uid})`}>
          <g style={{ transform: `translateY(${waterY - depth * 0.7}px)`, transition: 'transform 1.4s cubic-bezier(.3,.7,.2,1)' }}>
            <rect x={x1} y={0} width={depth + 2} height={400} style={{ fill: `rgb(var(${color}))` }} opacity="0.7" />
          </g>
        </g>
      )}

      {/* Umbrales */}
      {showDetail && critY !== null && (
        <g>
          <line x1={x0} x2={x1} y1={critY} y2={critY} style={{ stroke: 'rgb(var(--crit))' }} strokeWidth="1.6" strokeDasharray="5 4" />
          <text x={x0 - 6} y={critY + 4} textAnchor="end" fontSize="11" fontWeight="700" style={{ fill: 'rgb(var(--crit))' }}>{p.criticalPct}%</text>
        </g>
      )}
      {showDetail && fullLineY !== null && (
        <g>
          <line x1={x0} x2={x1} y1={fullLineY} y2={fullLineY} style={{ stroke: 'rgb(var(--ok))' }} strokeWidth="1.6" strokeDasharray="5 4" />
          <text x={x0 - 6} y={fullLineY + 4} textAnchor="end" fontSize="11" fontWeight="700" style={{ fill: 'rgb(var(--ok))' }}>{p.fullPct}%</text>
        </g>
      )}

      {/* Contorno */}
      <path d={bodyPath} fill="none" style={{ stroke: 'rgb(var(--sub))' }} strokeOpacity="0.55" strokeWidth="2.2" />
      {isCyl ? (
        <ellipse cx={cxs} cy={topY} rx={(x1 - x0) / 2} ry={ry} style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--sub))' }} strokeOpacity="0.55" strokeWidth="2.2" />
      ) : (
        <path d={topFace} style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--sub))' }} strokeOpacity="0.55" strokeWidth="2.2" strokeLinejoin="round" />
      )}

      {/* Soporte 3D + sensor JSN-SR04T */}
      <g>
        <path d={`M${cxs - 30} ${topY - (isCyl ? 2 : 6)} L${cxs - 14} ${46} L${cxs + 14} ${46} L${cxs + 30} ${topY - (isCyl ? 2 : 6)}`} fill="none" style={{ stroke: 'rgb(var(--mute))' }} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
        <rect x={cxs - 22} y={26} width={44} height={20} rx={5} style={{ fill: 'rgb(var(--ink))' }} />
        <circle cx={cxs - 11} cy={36} r={3} style={{ fill: p.online === false ? 'rgb(var(--idle))' : 'rgb(var(--ok))' }} className={p.online === false ? '' : 'live-dot'} />
        <rect x={cxs - 7} y={46} width={14} height={sensorFace - 46} rx={3} style={{ fill: 'rgb(var(--sub))' }} />
        <rect x={cxs - 9} y={sensorFace - 3} width={18} height={5} rx={2} style={{ fill: 'rgb(var(--ink))' }} />
        <path d={`M${cxs + 22} 36 C ${cxs + 50} 36, ${cxs + 40} 12, ${cxs + 70} 12`} fill="none" style={{ stroke: 'rgb(var(--mute))' }} strokeWidth="2.5" strokeLinecap="round" />
        {showDetail && <text x={cxs + 74} y={16} fontSize="10.5" fontWeight="600" style={{ fill: 'rgb(var(--mute))' }}>ESP32</text>}
      </g>

      {/* Pulso ultrasónico 40 kHz */}
      {p.online !== false && (
        <g className={cx(p.burst && 'sonar-burst')} style={{ ['--travel' as string]: `${travel}px` }} key={p.burst ? 'b' : 'n'}>
          {['', 'd2', 'd3'].map((d) => (
            <path key={d} className={cx('sonar-arc', d)} d={`M${cxs - 13} ${sensorFace + 4} Q${cxs} ${sensorFace + 11} ${cxs + 13} ${sensorFace + 4}`} fill="none" style={{ stroke: 'rgb(var(--ocean-soft))' }} strokeWidth="2.4" strokeLinecap="round" />
          ))}
        </g>
      )}

      {/* Cota de distancia medida */}
      {showDetail && p.distanceCm !== undefined && (
        <g>
          <line x1={x1 - 16} x2={x1 - 16} y1={sensorFace + 2} y2={waterY - 4} style={{ stroke: 'rgb(var(--ink))', transition: 'all 1.4s' }} strokeOpacity="0.55" strokeWidth="1.3" strokeDasharray="3 3" />
          <g style={{ transform: `translateY(${(sensorFace + waterY) / 2}px)`, transition: 'transform 1.4s cubic-bezier(.3,.7,.2,1)' }}>
            <rect x={x1 - 60} y={-11} width={56} height={20} rx={6} style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--line))' }} />
            <text x={x1 - 32} y={3.5} textAnchor="middle" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace" style={{ fill: 'rgb(var(--ink))' }}>d {p.distanceCm.toFixed(1)}</text>
          </g>
        </g>
      )}

      {/* Regla limnimétrica (cm de agua) */}
      {showDetail && (
        <g>
          <line x1={rulerX} x2={rulerX} y1={fullY} y2={botY} style={{ stroke: 'rgb(var(--mute))' }} strokeWidth="1.5" />
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={rulerX} x2={rulerX + (t.major ? 9 : 5)} y1={t.y} y2={t.y} style={{ stroke: 'rgb(var(--mute))' }} strokeWidth="1.3" />
              {t.major && <text x={rulerX + 13} y={t.y + 4} fontSize="11" fontFamily="JetBrains Mono, monospace" style={{ fill: 'rgb(var(--mute))' }}>{t.label}</text>}
            </g>
          ))}
          <text x={rulerX - 2} y={botY + 22} fontSize="10.5" fontWeight="600" style={{ fill: 'rgb(var(--mute))' }}>cm</text>
          <g style={{ transform: `translateY(${waterY}px)`, transition: 'transform 1.4s cubic-bezier(.3,.7,.2,1)' }}>
            <path d={`M${rulerX - 2} 0 l-8 -5 v10 z`} style={{ fill: `rgb(var(${color}))` }} />
          </g>
          <text x={x0 + 6} y={(topY + fullY) / 2 + 6} fontSize="9.5" fontWeight="700" letterSpacing="0.06em" style={{ fill: 'rgb(var(--mute))' }}>ZONA CIEGA</text>
        </g>
      )}
    </svg>
  );
}
