import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Building2, Eye, EyeOff, GraduationCap, Home, Loader2, Lock, Mail, Store, User, Wifi } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { TankVisual } from '../components/TankVisual';
import { Segmented, cx } from '../components/ui';
import { Logo } from '../components/Logo';
import type { AccountType } from '../types';
import { levelState } from '../lib/analytics';

const TYPES: { v: AccountType; label: string; icon: typeof Home; hint: string }[] = [
  { v: 'hogar', label: 'Hogar', icon: Home, hint: '1–2 tanques' },
  { v: 'comercio', label: 'Comercio', icon: Store, hint: 'Locales y negocios' },
  { v: 'condominio', label: 'Condominio', icon: Building2, hint: 'Edificios' },
];

function HeroTank() {
  const [pct, setPct] = useState(34);
  const [up, setUp] = useState(true);
  useEffect(() => {
    const h = setInterval(() => {
      setPct((p) => {
        const n = p + (up ? 2.2 : -1.4);
        if (n >= 88) setUp(false);
        if (n <= 18) setUp(true);
        return Math.max(15, Math.min(90, n));
      });
    }, 260);
    return () => clearInterval(h);
  }, [up]);
  return (
    <div className="relative mx-auto w-full max-w-[300px]">
      <TankVisual shape="cilindrico" pct={pct} state={levelState(pct, { critical: 20, full: 90 })} heightCm={105} offsetCm={25} distanceCm={25 + 105 * (1 - pct / 100)} criticalPct={20} fullPct={90} filling={up} />
      <div className="tnum absolute -left-4 top-[38%] rounded-2xl border border-white/10 bg-white/10 px-3 py-2 text-white backdrop-blur-md sm:-left-14">
        <div className="text-[0.7rem] uppercase tracking-widest text-white/60">Nivel</div>
        <div className="font-display text-3xl font-extrabold leading-none">{Math.round(pct)}%</div>
      </div>
      <div className="absolute -right-2 bottom-[18%] rounded-2xl border border-white/10 bg-white/10 px-3 py-2 text-white backdrop-blur-md sm:-right-10">
        <div className="text-[0.7rem] uppercase tracking-widest text-white/60">{up ? 'Llenando' : 'Consumo'}</div>
        <div className="tnum font-display text-xl font-bold">{up ? '+14.2 L/min' : '−0.6 L/min'}</div>
      </div>
    </div>
  );
}

export function Auth() {
  const { register, login, demoLogin } = useApp();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [type, setType] = useState<AccountType>('hogar');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy('form'); setErr(null);
    const r = mode === 'login' ? await login(email, pass) : await register(name, email, pass, type);
    setErr(r); setBusy(null);
  }
  async function demo() {
    setBusy('demo');
    await new Promise((r) => setTimeout(r, 60));
    await demoLogin();
  }

  return (
    <div className="caustics min-h-screen lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Panel de marca */}
      <section className="dark relative overflow-hidden bg-[#04121F] px-6 pb-10 pt-8 text-white sm:px-10 lg:flex lg:min-h-screen lg:flex-col lg:justify-between lg:py-12">
        <div className="drift pointer-events-none absolute -right-40 -top-40 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(circle,rgba(14,165,233,0.35),transparent_65%)]" />
        <div className="drift pointer-events-none absolute -bottom-52 -left-24 h-[30rem] w-[30rem] rounded-full bg-[radial-gradient(circle,rgba(16,185,129,0.18),transparent_65%)]" style={{ animationDelay: '-7s' }} />
        <div className="relative flex items-center gap-3">
          <Logo className="h-11 w-11" />
          <div>
            <div className="font-display text-2xl font-extrabold tracking-tight">AquaSense</div>
            <div className="text-sm text-sky-200/70">Monitoreo IoT de tanques de agua</div>
          </div>
        </div>
        <div className="relative mt-8 grid items-center gap-8 sm:grid-cols-[1fr_auto] lg:mt-0 lg:grid-cols-1 xl:grid-cols-[1fr_auto]">
          <div className="max-w-xl">
            <h1 className="font-display text-[2.4rem] font-extrabold leading-[1.02] sm:text-5xl xl:text-[3.6rem]">
              Visibilidad y tranquilidad sobre tus reservas de agua <span className="text-sky-300">en tiempo real.</span>
            </h1>
            <p className="mt-5 max-w-md text-lg text-sky-100/75">
              Un sensor ultrasónico en la tapa, un ESP32 en una caja IP65 y esta app: sabrás cuántos litros te quedan, cuándo llegó el agua y cuánto te dura.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2 text-sm">
              {['JSN-SR04T · 40 kHz', 'ESP32 Wi-Fi 2.4 GHz', 'Funciona sin internet', 'Varios tanques'].map((t) => (
                <li key={t} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-sky-100/80">{t}</li>
              ))}
            </ul>
          </div>
          <div className="hidden w-[240px] sm:block xl:w-[280px]"><HeroTank /></div>
        </div>
        <div className="relative mt-8 hidden items-center gap-2 text-sm text-sky-200/60 lg:flex">
          <Wifi size={16} /> Nodos AQS-001 · AQS-002 · AQS-003 listos para la demostración
        </div>
      </section>

      {/* Formulario */}
      <section className="flex items-start justify-center px-4 py-8 sm:px-8 lg:items-center lg:py-12">
        <div className="rise w-full max-w-md">
          <button
            onClick={demo}
            disabled={!!busy}
            className="group relative w-full overflow-hidden rounded-2xl bg-gradient-to-br from-ocean to-ocean-deep p-[2px] text-left shadow-[0_18px_40px_-18px_rgb(var(--ocean)/0.9)] transition active:scale-[0.99]"
          >
            <div className="shimmer absolute inset-0" />
            <div className="relative flex items-center gap-4 rounded-[14px] bg-gradient-to-br from-ocean to-ocean-deep px-5 py-4 text-white">
              <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/15">
                {busy === 'demo' ? <Loader2 className="spin" /> : <GraduationCap />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-lg font-bold leading-tight">Acceso Rápido Demo</span>
                <span className="block text-sm text-white/80">{busy === 'demo' ? 'Generando 30 días de lecturas…' : 'Evaluación académica · 3 tanques simulados'}</span>
              </span>
              <ArrowRight className="transition group-hover:translate-x-1" />
            </div>
          </button>

          <div className="my-6 flex items-center gap-3 text-sm text-mute">
            <span className="h-px flex-1 bg-line" /> o con tu cuenta <span className="h-px flex-1 bg-line" />
          </div>

          <div className="card p-5 sm:p-7">
            <Segmented
              className="mb-6 w-full"
              value={mode}
              onChange={(m) => { setMode(m); setErr(null); }}
              options={[{ value: 'login', label: 'Iniciar sesión' }, { value: 'register', label: 'Crear cuenta' }]}
            />
            <form onSubmit={submit} className="grid gap-4">
              {mode === 'register' && (
                <Field id="name" icon={User} label="Nombre" value={name} onChange={setName} placeholder="Ej. María González" autoComplete="name" />
              )}
              <Field id="email" icon={Mail} label="Correo electrónico" type="email" value={email} onChange={setEmail} placeholder="correo@ejemplo.com" autoComplete="email" />
              <div>
                <label htmlFor="pass" className="label">Contraseña</label>
                <div className="relative">
                  <Lock size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
                  <input id="pass" className="input pl-11 pr-12" type={show ? 'text' : 'password'} value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Mínimo 6 caracteres" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required />
                  <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-mute hover:text-ink" aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                    {show ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>
              </div>
              {mode === 'register' && (
                <div>
                  <span className="label">Tipo de cuenta</span>
                  <div className="grid grid-cols-3 gap-2">
                    {TYPES.map((t) => (
                      <button type="button" key={t.v} onClick={() => setType(t.v)}
                        className={cx('flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-center transition', type === t.v ? 'border-ocean bg-ocean/10 text-ocean ring-4 ring-ocean/10' : 'border-line bg-raised text-sub hover:border-ocean/40')}>
                        <t.icon size={22} />
                        <span className="text-sm font-bold">{t.label}</span>
                        <span className="text-[0.7rem] leading-tight text-mute">{t.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {err && <p className="rounded-xl bg-crit/10 px-4 py-3 text-sm font-semibold text-crit" role="alert">{err}</p>}
              <button className="btn-primary mt-1 py-3.5 text-lg" disabled={!!busy}>
                {busy === 'form' && <Loader2 size={20} className="spin" />}
                {mode === 'login' ? 'Entrar' : 'Crear cuenta y vincular tanque'}
              </button>
            </form>
          </div>
          <p className="mt-5 text-center text-sm text-mute">
            Tus datos se guardan en este dispositivo y la app sigue funcionando sin internet.
          </p>
        </div>
      </section>
    </div>
  );
}

function Field({ id, icon: Icon, label, value, onChange, type = 'text', placeholder, autoComplete }: {
  id: string; icon: typeof Mail; label: string; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; autoComplete?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <Icon size={19} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-mute" />
        <input id={id} className="input pl-11" type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} required />
      </div>
    </div>
  );
}
