import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Cpu, Eye, EyeOff, Loader2, Radio, Wifi } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { Modal, cx } from '../components/ui';
import { GeometryForm } from '../components/GeometryForm';
import { TankVisual } from '../components/TankVisual';
import type { Geometry, Thresholds, UsageProfile } from '../types';
import { capacityOf, geometryFromCatalog, geometryIssues } from '../lib/physics';
import { levelState } from '../lib/analytics';
import { fmtInt } from '../lib/format';

const STEPS = ['Vincular hardware', 'Geometría y capacidad', 'Umbrales de alerta'];

export function Onboarding() {
  const { wizardOpen, setWizardOpen, addTank, myTanks, user, toast, data } = useApp();
  const [step, setStep] = useState(0);
  const nextCode = `AQS-${String(myTanks.length + 1).padStart(3, '0')}`;
  const [code, setCode] = useState(nextCode);
  const [ssid, setSsid] = useState('');
  const [wpass, setWpass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [prov, setProv] = useState(0); // 0 nada · 1..3 progreso · 4 listo
  const [name, setName] = useState('');
  const [geo, setGeo] = useState<Geometry>(geometryFromCatalog('cil-1000'));
  const [th, setTh] = useState<Thresholds>({ critical: 20, full: 90 });
  const [profile, setProfile] = useState<UsageProfile>(user?.accountType ?? 'hogar');
  const [startPct, setStartPct] = useState(64);

  useEffect(() => {
    if (wizardOpen) {
      setStep(0); setCode(nextCode); setSsid(''); setWpass(''); setProv(0);
      setName(myTanks.length ? `Tanque ${myTanks.length + 1}` : 'Tanque Principal');
      setGeo(geometryFromCatalog('cil-1000')); setTh({ critical: 20, full: 90 }); setProfile(user?.accountType ?? 'hogar');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardOpen]);

  const codeOk = /^AQS-\d{3}$/.test(code);
  const codeTaken = myTanks.some((t) => t.device.code === code);
  const ssidOk = ssid.trim().length >= 2;

  async function provision() {
    for (let i = 1; i <= 3; i++) { setProv(i); await new Promise((r) => setTimeout(r, 1100)); }
    setProv(4);
  }

  function finish() {
    addTank({ name: name.trim() || 'Mi tanque', geometry: geo, thresholds: th, deviceCode: code, ssid: ssid.trim(), profile, startPct });
    setWizardOpen(false);
    toast({ kind: 'success', title: 'Tanque vinculado', detail: `${name} · ${code} ya está reportando.` });
  }

  const canNext = step === 0 ? prov === 4 && codeOk && !codeTaken : step === 1 ? geometryIssues(geo).length === 0 && name.trim().length > 0 : true;
  const provSteps = [
    `Buscando el punto de acceso "${code}-Setup" del ESP32…`,
    `Enviando credenciales de "${ssid || 'su red'}" (2.4 GHz)…`,
    'Verificando primera lectura del JSN-SR04T…',
  ];

  return (
    <Modal open={wizardOpen} onClose={() => setWizardOpen(false)} wide
      title={<span className="flex items-center gap-2"><Cpu className="text-ocean" /> Nuevo tanque y dispositivo</span>}
      footer={
        <div className="flex items-center justify-between gap-3">
          <button className="btn-ghost" onClick={() => (step ? setStep(step - 1) : setWizardOpen(false))}>
            <ArrowLeft size={18} /> {step ? 'Atrás' : 'Cancelar'}
          </button>
          {step < 2 ? (
            <button className="btn-primary px-6" disabled={!canNext} onClick={() => setStep(step + 1)}>Continuar <ArrowRight size={18} /></button>
          ) : (
            <button className="btn-primary px-6" onClick={finish}><Check size={18} /> Crear tanque</button>
          )}
        </div>
      }>
      {/* Stepper */}
      <ol className="mb-6 grid grid-cols-3 gap-2">
        {STEPS.map((s, i) => (
          <li key={s} className="min-w-0">
            <div className={cx('h-1.5 rounded-full transition-colors duration-500', i <= step ? 'bg-ocean' : 'bg-line')} />
            <div className={cx('mt-2 flex items-center gap-1.5 text-sm font-semibold', i === step ? 'text-ink' : 'text-mute')}>
              <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full text-[0.7rem]', i < step ? 'bg-ok text-white' : i === step ? 'bg-ocean text-white' : 'bg-line text-sub')}>
                {i < step ? <Check size={12} /> : i + 1}
              </span>
              <span className="truncate">{s}</span>
            </div>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="rise grid gap-6 md:grid-cols-[1fr_1fr]">
          <div className="grid content-start gap-4">
            <div>
              <label htmlFor="wz-code" className="label">Código del nodo ESP32</label>
              <input id="wz-code" className="input font-mono text-xl font-bold tracking-wider" value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setProv(0); }} placeholder="AQS-001" maxLength={7} />
              <p className={cx('mt-1 text-sm', !codeOk || codeTaken ? 'text-crit' : 'text-mute')}>
                {!codeOk ? 'Formato: AQS- seguido de 3 dígitos (está en la etiqueta de la caja IP65).' : codeTaken ? 'Ese código ya está vinculado a otro de sus tanques.' : 'Lo encuentra en la etiqueta de la caja estanca.'}
              </p>
            </div>
            <div>
              <label htmlFor="wz-ssid" className="label">Red Wi-Fi 2.4 GHz del hogar</label>
              <div className="relative">
                <Wifi size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
                <input id="wz-ssid" className="input pl-11" value={ssid} onChange={(e) => { setSsid(e.target.value); setProv(0); }} placeholder="Nombre de la red (SSID)" />
              </div>
            </div>
            <div>
              <label htmlFor="wz-wpass" className="label">Contraseña del Wi-Fi</label>
              <div className="relative">
                <input id="wz-wpass" className="input pr-12" type={showPass ? 'text' : 'password'} value={wpass} onChange={(e) => setWpass(e.target.value)} placeholder="Se envía sólo al ESP32" />
                <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-mute" aria-label="Mostrar contraseña">
                  {showPass ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              <p className="mt-1 text-sm text-mute">El ESP32 sólo funciona en 2.4 GHz (802.11 b/g/n). Las redes de 5 GHz no aparecen.</p>
            </div>
            <button className="btn-primary py-3" disabled={!codeOk || codeTaken || !ssidOk || (prov > 0 && prov < 4)} onClick={provision}>
              {prov > 0 && prov < 4 ? <Loader2 size={19} className="spin" /> : <Radio size={19} />}
              {prov === 4 ? 'Aprovisionar de nuevo' : 'Aprovisionar dispositivo'}
            </button>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-line bg-raised p-5">
            <div className="eyebrow mb-4">Estado del aprovisionamiento</div>
            <ol className="grid gap-4">
              {provSteps.map((s, i) => {
                const st = prov > i + 1 || prov === 4 ? 'done' : prov === i + 1 ? 'run' : 'wait';
                return (
                  <li key={i} className="flex items-start gap-3">
                    <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full transition', st === 'done' ? 'bg-ok text-white pop' : st === 'run' ? 'bg-ocean/15 text-ocean' : 'bg-line text-mute')}>
                      {st === 'done' ? <Check size={16} /> : st === 'run' ? <Loader2 size={16} className="spin" /> : i + 1}
                    </span>
                    <span className={cx('pt-1 text-[0.95rem]', st === 'wait' ? 'text-mute' : 'text-ink')}>{s}</span>
                  </li>
                );
              })}
            </ol>
            {prov === 4 && (
              <div className="pop mt-5 rounded-xl bg-ok/12 p-4">
                <div className="font-display text-lg font-bold text-[rgb(4_120_87)] dark:text-ok">Nodo {code} en línea</div>
                <div className="tnum mt-1 font-mono text-sm text-sub">SSID {ssid} · −{55 + (code.charCodeAt(6) % 12)} dBm · firmware v1.2.0</div>
              </div>
            )}
            {prov === 0 && (
              <p className="mt-5 text-sm text-mute">
                Conecte la fuente de 5 V. El ESP32 abre una red temporal <span className="font-mono">{code}-Setup</span> para recibir sus credenciales; luego se une a su Wi-Fi y comienza a reportar cada 60 s.
              </p>
            )}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="rise grid gap-5">
          <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
            <div>
              <label htmlFor="wz-name" className="label">Nombre del tanque</label>
              <input id="wz-name" className="input text-lg font-semibold" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Tanque Casa Abuelos" />
            </div>
            <div>
              <label htmlFor="wz-profile" className="label">Uso principal</label>
              <select id="wz-profile" className="input" value={profile} onChange={(e) => setProfile(e.target.value as UsageProfile)}>
                <option value="hogar">Hogar</option>
                <option value="comercio">Comercio</option>
                <option value="condominio">Condominio / Edificio</option>
              </select>
            </div>
          </div>
          <GeometryForm value={geo} onChange={setGeo} deviceCode={code} idPrefix="wz" />
        </div>
      )}

      {step === 2 && (
        <div className="rise grid items-center gap-6 md:grid-cols-[1fr_260px]">
          <div className="grid gap-6">
            <ThresholdSlider id="wz-crit" label="Alerta crítica" tone="crit" value={th.critical} min={5} max={45} onChange={(critical) => setTh({ ...th, critical })}
              help="Por debajo de este nivel la app le avisa y puede cortar la bomba hidroneumática para que no trabaje en seco." />
            <ThresholdSlider id="wz-full" label="Alerta de tanque lleno" tone="ok" value={th.full} min={60} max={100} onChange={(full) => setTh({ ...th, full })}
              help="Útil para saber cuándo cerrar la llave de paso o detectar fallas del flotador." />
            {data.settings.simEnabled && (
              <ThresholdSlider id="wz-start" label="Nivel inicial (modo simulación)" tone="ocean" value={startPct} min={5} max={100} onChange={setStartPct}
                help="Sólo para el hardware simulado: con qué nivel arranca el nuevo tanque." />
            )}
            <div className="rounded-2xl bg-raised p-4 text-sm text-sub ring-1 ring-line">
              <b className="text-ink">{name}</b> · {code} · {geo.shape === 'cilindrico' ? 'Cilíndrico' : 'Rectangular'} · {fmtInt(capacityOf(geo))} L · H útil {geo.heightCm} cm · offset {geo.offsetCm} cm
            </div>
          </div>
          <div className="mx-auto w-full max-w-[240px]">
            <TankVisual shape={geo.shape} pct={startPct} state={levelState(startPct, th)} heightCm={geo.heightCm} offsetCm={geo.offsetCm} criticalPct={th.critical} fullPct={th.full} distanceCm={geo.offsetCm + geo.heightCm * (1 - startPct / 100)} />
          </div>
        </div>
      )}
    </Modal>
  );
}

export function ThresholdSlider({ id, label, value, min, max, onChange, help, tone }: {
  id: string; label: string; value: number; min: number; max: number; onChange: (n: number) => void; help?: string; tone: 'crit' | 'ok' | 'ocean' | 'warn';
}) {
  const color = { crit: 'text-crit', ok: 'text-ok', ocean: 'text-ocean', warn: 'text-warn' }[tone];
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="font-bold">{label}</label>
        <span className={cx('tnum font-display text-3xl font-extrabold', color)}>{value}%</span>
      </div>
      <input id={id} type="range" className="range w-full" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))}
        style={{ background: `linear-gradient(90deg, rgb(var(--${tone === 'ocean' ? 'ocean' : tone})) ${pct}%, rgb(var(--line)) ${pct}%)` }} />
      {help && <p className="mt-1.5 text-sm text-mute">{help}</p>}
    </div>
  );
}
