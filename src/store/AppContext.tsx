import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AccountType, AppData, Geometry, Notifications, Pump, Scenario, Settings, Tab, Tank, Thresholds, UsageProfile, ValidationRow, ViewMode } from '../types';
import { draftOf, emit, flushBuffer, newSim, tick, detect, appendReading, type Alert } from '../lib/engine';
import { capacityOf, distanceFromLiters, levelFromDistance } from '../lib/physics';
import { DEMO_EMAIL, DEMO_PASS, newDevice, newTank, seedDemo } from '../lib/seed';
import { beep, fetchMeasurements, hashPass, nativeNotify } from '../lib/platform';
import { uid } from '../lib/format';

const KEY = 'aquasense:v1';

const DEFAULT_SETTINGS: Settings = { theme: 'system', largeText: false, simEnabled: true, simSpeed: 1, supabaseUrl: '', supabaseKey: '' };

function empty(): AppData {
  return { version: 1, users: [], sessionUserId: null, tanks: [], readings: {}, events: [], validations: {}, sim: {}, clockOffset: 0, settings: DEFAULT_SETTINGS, activeTankId: null };
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const d = JSON.parse(raw) as AppData;
    // Al reabrir: todos los nodos simulados vuelven en línea y sin reinicios pendientes.
    d.tanks = d.tanks.map((t) => ({ ...t, device: { ...t.device, online: true, rebootingUntil: undefined } }));
    Object.values(d.sim).forEach((s) => { s.wifiDownUntil = undefined; });
    return { ...empty(), ...d, settings: { ...DEFAULT_SETTINGS, ...d.settings } };
  } catch {
    return empty();
  }
}

export interface Toast { id: string; kind: Alert['kind'] | 'info' | 'error' | 'success'; title: string; detail?: string }

export interface NewTankInput {
  name: string;
  geometry: Geometry;
  thresholds: Thresholds;
  deviceCode: string;
  ssid: string;
  profile: UsageProfile;
  startPct?: number;
}

interface Ctx {
  data: AppData;
  now: number;
  user: AppData['users'][number] | null;
  myTanks: Tank[];
  active: Tank | null;
  // UI
  tab: Tab; setTab: (t: Tab) => void;
  view: ViewMode; setView: (v: ViewMode) => void;
  wizardOpen: boolean; setWizardOpen: (v: boolean) => void;
  simOpen: boolean; setSimOpen: (v: boolean) => void;
  toasts: Toast[]; toast: (t: Omit<Toast, 'id'>) => void; dismissToast: (id: string) => void;
  alarm: Alert | null; dismissAlarm: () => void;
  pingAt: Record<string, number>;
  cloud: { ok: boolean | null; msg: string };
  // Auth
  register: (name: string, email: string, pass: string, type: AccountType) => Promise<string | null>;
  login: (email: string, pass: string) => Promise<string | null>;
  demoLogin: () => Promise<void>;
  logout: () => void;
  // Tanques
  addTank: (i: NewTankInput) => string;
  updateTank: (id: string, patch: Partial<Pick<Tank, 'name' | 'geometry' | 'thresholds' | 'notifications'>>) => void;
  deleteTank: (id: string) => void;
  setActive: (id: string) => void;
  setSettings: (p: Partial<Settings>) => void;
  // Dispositivo
  ping: (id: string) => void;
  setIntervalSec: (id: string, s: number) => void;
  syncBuffer: (id: string) => void;
  reboot: (id: string) => void;
  setPump: (id: string, p: Partial<Pump>) => void;
  // Simulación
  setDistance: (id: string, cm: number) => void;
  runScenario: (id: string, s: Scenario | 'wifi') => void;
  resetClock: () => void;
  resetDemo: () => void;
  testAlert: (id: string) => void;
  setValidation: (id: string, rows: ValidationRow[]) => void;
  setNotifications: (id: string, n: Partial<Notifications>) => void;
}

const AppCtx = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(load);
  const ref = useRef(data);
  const [nowTick, setNowTick] = useState(Date.now());
  const [tab, setTab] = useState<Tab>('inicio');
  const [view, setView] = useState<ViewMode>('single');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [alarm, setAlarm] = useState<Alert | null>(null);
  const [pingAt, setPingAt] = useState<Record<string, number>>({});
  const [cloud, setCloud] = useState<{ ok: boolean | null; msg: string }>({ ok: null, msg: 'Sin configurar' });

  const update = useCallback((fn: (d: AppData) => AppData) => {
    ref.current = fn(ref.current);
    setData(ref.current);
  }, []);

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = uid();
    setToasts((ts) => [...ts.slice(-3), { ...t, id }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 5200);
  }, []);
  const dismissToast = useCallback((id: string) => setToasts((ts) => ts.filter((x) => x.id !== id)), []);

  const handleAlerts = useCallback((alerts: Alert[]) => {
    for (const a of alerts) {
      const tank = ref.current.tanks.find((t) => t.id === a.tankId);
      const n = tank?.notifications;
      if (a.kind === 'critical') {
        if (n?.push !== false) setAlarm(a);
        if (n?.sound !== false) beep('alarm');
      } else {
        toast({ kind: a.kind, title: a.title, detail: a.detail });
        if (n?.sound && (a.kind === 'supply' || a.kind === 'leak')) beep('chime');
      }
      if (n?.push) nativeNotify(a.title, a.detail);
    }
  }, [toast]);

  // Persistencia (debounce)
  useEffect(() => {
    const h = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify(ref.current)); } catch (e) { console.warn('No se pudo guardar', e); }
    }, 700);
    return () => clearTimeout(h);
  }, [data]);

  // Tema y texto grande
  useEffect(() => {
    const apply = () => {
      const t = data.settings.theme;
      const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#04101A' : '#0284C7');
    };
    apply();
    document.documentElement.classList.toggle('large-text', data.settings.largeText);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [data.settings.theme, data.settings.largeText]);

  // Bucle del simulador (1 s real)
  useEffect(() => {
    let last = Date.now();
    const h = setInterval(() => {
      const t = Date.now();
      const dt = Math.min(5000, t - last);
      last = t;
      const { next, alerts } = tick(ref.current, t, dt);
      if (next !== ref.current) { ref.current = next; setData(next); }
      setNowTick(t);
      if (alerts.length) handleAlerts(alerts);
    }, 1000);
    return () => clearInterval(h);
  }, [handleAlerts]);

  // Modo Hardware real: sondeo a Supabase
  useEffect(() => {
    const s = data.settings;
    if (s.simEnabled || !s.supabaseUrl || !s.supabaseKey || !data.sessionUserId) {
      setCloud({ ok: null, msg: s.simEnabled ? 'Modo simulación activo' : 'Configure URL y clave de Supabase' });
      return;
    }
    let stop = false;
    const poll = async () => {
      const cur = ref.current;
      const mine = cur.tanks.filter((t) => t.userId === cur.sessionUserId);
      try {
        for (const tank of mine) {
          const rs = cur.readings[tank.id] ?? [];
          const since = new Date(rs.length ? rs[rs.length - 1][0] : Date.now() - 86400_000).toISOString();
          const rows = await fetchMeasurements(s.supabaseUrl, s.supabaseKey, tank.device.code, since);
          if (stop || !rows.length) continue;
          const alerts: Alert[] = [];
          update((d) => {
            const dr = draftOf(d);
            const tk = dr.tanks.find((x) => x.id === tank.id)!;
            const sim = dr.sim[tank.id] ?? newSim(tk, 'hogar');
            dr.sim[tank.id] = sim;
            for (const r of rows) {
              appendReading(dr, tk, [Date.parse(r.created_at), Number(r.distance_cm)]);
              if (r.rssi) tk.device.rssi = r.rssi;
            }
            tk.device.lastSeen = Date.parse(rows[rows.length - 1].created_at);
            tk.device.online = true;
            alerts.push(...detect(dr, tk, sim, Date.now()));
            return dr;
          });
          handleAlerts(alerts);
        }
        setCloud({ ok: true, msg: `Sincronizado ${new Date().toLocaleTimeString('es-MX')}` });
      } catch (e) {
        setCloud({ ok: false, msg: (e as Error).message || 'Sin conexión con Supabase' });
      }
    };
    poll();
    const h = setInterval(poll, 15000);
    return () => { stop = true; clearInterval(h); };
  }, [data.settings, data.sessionUserId, update, handleAlerts]);

  const now = nowTick + data.clockOffset;
  const user = data.users.find((u) => u.id === data.sessionUserId) ?? null;
  const myTanks = useMemo(() => data.tanks.filter((t) => t.userId === data.sessionUserId), [data.tanks, data.sessionUserId]);
  const active = myTanks.find((t) => t.id === data.activeTankId) ?? myTanks[0] ?? null;

  /* ---------------- Auth ---------------- */
  const register = useCallback(async (name: string, email: string, pass: string, type: AccountType) => {
    const e = email.trim().toLowerCase();
    if (!name.trim()) return 'Escriba su nombre.';
    if (!/^\S+@\S+\.\S+$/.test(e)) return 'El correo no parece válido.';
    if (pass.length < 6) return 'La contraseña debe tener al menos 6 caracteres.';
    if (ref.current.users.some((u) => u.email === e)) return 'Ya existe una cuenta con ese correo. Inicie sesión.';
    const passHash = await hashPass(e, pass);
    const user = { id: uid(), name: name.trim(), email: e, passHash, accountType: type, createdAt: Date.now() };
    update((d) => ({ ...d, users: [...d.users, user], sessionUserId: user.id, activeTankId: null }));
    setTab('inicio');
    setWizardOpen(true);
    return null;
  }, [update]);

  const login = useCallback(async (email: string, pass: string) => {
    const e = email.trim().toLowerCase();
    const u = ref.current.users.find((x) => x.email === e);
    if (!u) return 'No encontramos una cuenta con ese correo.';
    if ((await hashPass(e, pass)) !== u.passHash) return 'La contraseña no coincide.';
    update((d) => ({ ...d, sessionUserId: u.id, activeTankId: d.tanks.find((t) => t.userId === u.id)?.id ?? null }));
    setTab('inicio');
    return null;
  }, [update]);

  const demoBusy = useRef(false);
  const demoLogin = useCallback(async () => {
    if (demoBusy.current) return;
    demoBusy.current = true;
    setTimeout(() => { demoBusy.current = false; }, 1500);
    let u = ref.current.users.find((x) => x.email === DEMO_EMAIL);
    if (!u) {
      u = { id: uid(), name: 'Evaluador Académico', email: DEMO_EMAIL, passHash: await hashPass(DEMO_EMAIL, DEMO_PASS), accountType: 'condominio', createdAt: Date.now(), isDemo: true };
      const created = u;
      update((d) => seedDemo({ ...d, users: [...d.users, created], sessionUserId: created.id, settings: { ...d.settings, simEnabled: true } }, created.id, Date.now() + d.clockOffset));
    } else {
      const id = u.id;
      update((d) => ({ ...d, sessionUserId: id, activeTankId: d.tanks.find((t) => t.userId === id)?.id ?? null }));
    }
    setTab('inicio');
    setView('single');
  }, [update]);

  // Enlace directo para la exposición: https://…/#demo entra a la cuenta demo.
  useEffect(() => {
    const h = location.hash.replace('#', '');
    if (!h.startsWith('demo')) return;
    const [, t] = h.split('-');
    const tabs: Tab[] = ['inicio', 'historial', 'eventos', 'dispositivo', 'laboratorio'];
    demoLogin().then(() => {
      if (t === 'grid') setView('grid');
      else if (tabs.includes(t as Tab)) setTab(t as Tab);
      if (t === 'sim') setSimOpen(true);
      if (t === 'nuevo') setWizardOpen(true);
      history.replaceState(null, '', location.pathname);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const logout = useCallback(() => { update((d) => ({ ...d, sessionUserId: null })); setAlarm(null); setSimOpen(false); }, [update]);

  const resetDemo = useCallback(() => {
    const u = ref.current.users.find((x) => x.email === DEMO_EMAIL);
    if (!u) return;
    update((d) => {
      const ids = new Set(d.tanks.filter((t) => t.userId === u.id).map((t) => t.id));
      const strip = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => !ids.has(k)));
      const base: AppData = { ...d, clockOffset: 0, tanks: d.tanks.filter((t) => !ids.has(t.id)), readings: strip(d.readings), sim: strip(d.sim), validations: strip(d.validations), events: d.events.filter((e) => !ids.has(e.tankId)), settings: { ...d.settings, simSpeed: 1, simEnabled: true } };
      return seedDemo(base, u.id, Date.now());
    });
    toast({ kind: 'success', title: 'Demo restablecida', detail: '3 tanques con 30 días de historial nuevo.' });
  }, [update, toast]);

  /* ---------------- Tanques ---------------- */
  const addTank = useCallback((i: NewTankInput) => {
    const t0 = Date.now() + ref.current.clockOffset;
    const tank = newTank(ref.current.sessionUserId!, i.name, i.geometry, newDevice(i.deviceCode, i.ssid, t0, -55 - Math.round(Math.random() * 15)), t0);
    tank.thresholds = i.thresholds;
    update((d) => {
      const dr = draftOf(d);
      const sim = newSim(tank, i.profile, i.startPct ?? 64, t0);
      sim.lastEmit = t0 - 3600_000;
      dr.tanks.push(tank);
      dr.sim[tank.id] = sim;
      dr.readings[tank.id] = [];
      dr.activeTankId = tank.id;
      if (d.settings.simEnabled) emit(dr, tank, sim, t0);
      dr.events = [...dr.events, { id: uid(), tankId: tank.id, t: t0, type: 'config', title: 'Tanque vinculado', detail: `${i.deviceCode} aprovisionado en la red ${i.ssid}. Capacidad ${Math.round(capacityOf(i.geometry))} L.` }];
      return dr;
    });
    return tank.id;
  }, [update]);

  const updateTank = useCallback<Ctx['updateTank']>((id, patch) => {
    update((d) => {
      const dr = draftOf(d);
      const tk = dr.tanks.find((t) => t.id === id);
      if (!tk) return d;
      Object.assign(tk, patch);
      if (patch.geometry) {
        const sim = dr.sim[id];
        if (sim) {
          const last = dr.readings[id]?.at(-1);
          sim.levelL = last ? levelFromDistance(patch.geometry, last[1]).liters : sim.levelL;
        }
        dr.events = [...dr.events, { id: uid(), tankId: id, t: Date.now() + d.clockOffset, type: 'config', title: 'Calibración actualizada', detail: `Forma ${patch.geometry.shape}, ${Math.round(capacityOf(patch.geometry))} L, H útil ${patch.geometry.heightCm} cm, offset ${patch.geometry.offsetCm} cm.` }];
      }
      return dr;
    });
  }, [update]);

  const deleteTank = useCallback((id: string) => {
    update((d) => {
      const strip = <T,>(r: Record<string, T>) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== id));
      const tanks = d.tanks.filter((t) => t.id !== id);
      return { ...d, tanks, readings: strip(d.readings), sim: strip(d.sim), validations: strip(d.validations), events: d.events.filter((e) => e.tankId !== id), activeTankId: tanks.find((t) => t.userId === d.sessionUserId)?.id ?? null };
    });
  }, [update]);

  const setActive = useCallback((id: string) => update((d) => ({ ...d, activeTankId: id })), [update]);

  const setSettings = useCallback((p: Partial<Settings>) => {
    update((d) => {
      let next: AppData = { ...d, settings: { ...d.settings, ...p } };
      // Al pasar a hardware real, el reloj vuelve a la hora real y se descartan lecturas "del futuro".
      if (p.simEnabled === false && d.clockOffset !== 0) {
        const cut = Date.now();
        next = { ...next, clockOffset: 0, settings: { ...next.settings, simSpeed: 1 }, readings: Object.fromEntries(Object.entries(d.readings).map(([k, rs]) => [k, rs.filter((r) => r[0] <= cut)])), events: d.events.filter((e) => e.t <= cut) };
      }
      return next;
    });
  }, [update]);

  /* ---------------- Dispositivo ---------------- */
  const withTank = useCallback((id: string, fn: (dr: ReturnType<typeof draftOf>, tk: Tank, simNow: number) => Alert[] | void) => {
    let alerts: Alert[] = [];
    update((d) => {
      const dr = draftOf(d);
      const tk = dr.tanks.find((t) => t.id === id);
      if (!tk) return d;
      alerts = fn(dr, tk, Date.now() + d.clockOffset) || [];
      return dr;
    });
    if (alerts.length) handleAlerts(alerts);
  }, [update, handleAlerts]);

  const ping = useCallback((id: string) => {
    setPingAt((p) => ({ ...p, [id]: Date.now() }));
    const tk = ref.current.tanks.find((t) => t.id === id);
    if (!ref.current.settings.simEnabled) { toast({ kind: 'info', title: 'Solicitud enviada', detail: 'El nodo físico responderá en su próximo ciclo de sincronización.' }); return; }
    if (tk && !tk.device.online) { toast({ kind: 'error', title: 'Nodo sin conexión', detail: 'La orden se entregará cuando el ESP32 recupere el Wi-Fi.' }); return; }
    withTank(id, (dr, t, now) => emit(dr, t, dr.sim[id], now));
    toast({ kind: 'success', title: 'Lectura recibida', detail: `${tk?.device.code} respondió al ping.` });
  }, [withTank, toast]);

  const setIntervalSec = useCallback((id: string, s: number) => {
    withTank(id, (dr, tk, now) => {
      tk.device.intervalSec = s;
      dr.events = [...dr.events, { id: uid(), tankId: id, t: now, type: 'config', title: 'Intervalo de muestreo actualizado', detail: `El ESP32 ahora envía una lectura cada ${s >= 60 ? `${s / 60} min` : `${s} s`}.` }];
    });
  }, [withTank]);

  const syncBuffer = useCallback((id: string) => {
    let n = 0;
    withTank(id, (dr, tk, now) => { if (tk.device.online) n = flushBuffer(dr, tk, dr.sim[id], now); });
    toast(n ? { kind: 'reconnect', title: 'Buffer sincronizado', detail: `${n} lecturas subidas a la nube.` } : { kind: 'info', title: 'Buffer vacío', detail: 'No hay lecturas pendientes en la memoria flash.' });
  }, [withTank, toast]);

  const reboot = useCallback((id: string) => {
    withTank(id, (dr, tk, now) => {
      tk.device.rebootingUntil = Date.now() + 6000;
      tk.device.online = false;
      dr.events = [...dr.events, { id: uid(), tankId: id, t: now, type: 'config', title: 'Reinicio remoto solicitado', detail: `${tk.device.code} se reiniciará y sincronizará su buffer.` }];
    });
    toast({ kind: 'info', title: 'Reiniciando nodo…', detail: 'Volverá en línea en unos segundos.' });
  }, [withTank, toast]);

  const setPump = useCallback((id: string, p: Partial<Pump>) => {
    withTank(id, (dr, tk, now) => {
      const before = tk.device.pump;
      tk.device.pump = { ...before, ...p };
      const sim = dr.sim[id];
      if (p.mode) sim.pumpAutoOff = false;
      if (p.on !== undefined && p.on !== before.on) {
        dr.events = [...dr.events, { id: uid(), tankId: id, t: now, type: 'pump', title: p.on ? 'Bomba encendida a distancia' : 'Bomba apagada a distancia', detail: 'Orden manual enviada al relé por Wi-Fi.' }];
      }
      if (p.mode && p.mode !== before.mode) {
        dr.events = [...dr.events, { id: uid(), tankId: id, t: now, type: 'pump', title: p.mode === 'auto' ? 'Protección automática activada' : 'Modo manual de bomba', detail: p.mode === 'auto' ? `El relé cortará la bomba bajo ${tk.thresholds.critical}%.` : 'Usted controla el encendido desde la app.' }];
      }
    });
  }, [withTank]);

  /* ---------------- Simulación ---------------- */
  const setDistance = useCallback((id: string, cm: number) => {
    withTank(id, (dr, tk, now) => {
      const sim = dr.sim[id];
      sim.scenario = 'hold';
      sim.levelL = levelFromDistance(tk.geometry, cm).liters;
      if (!tk.device.online) return;
      const r: [number, number] = [Math.round(now), Math.round(distanceFromLiters(tk.geometry, sim.levelL) * 10) / 10];
      sim.lastEmit = now;
      tk.device.lastSeen = now;
      appendReading(dr, tk, r);
      return detect(dr, tk, sim, now);
    });
  }, [withTank]);

  const runScenario = useCallback((id: string, s: Scenario | 'wifi') => {
    withTank(id, (_dr, tk) => {
      const sim = _dr.sim[id];
      if (s === 'wifi') { sim.wifiDownUntil = Date.now() + 25000; return; }
      sim.scenario = s;
      if (s === 'critical' && tk.device.pump.mode === 'manual' && !tk.device.pump.on) tk.device.pump.on = true;
    });
    const labels: Record<string, string> = {
      supply: 'Simulando llegada de agua desde la red',
      normal: 'Consumo normal reanudado',
      leak: 'Simulando posible fuga',
      critical: 'Descendiendo hacia nivel crítico',
      wifi: 'Wi-Fi caído por 25 s: el nodo guardará lecturas en flash',
    };
    if (labels[s]) toast({ kind: 'info', title: labels[s] });
  }, [withTank, toast]);

  /** Vuelve el reloj simulado a la hora real y descarta lecturas/eventos "del futuro". */
  const resetClock = useCallback(() => {
    update((d) => {
      const cut = Date.now();
      const dr = draftOf(d);
      dr.clockOffset = 0;
      dr.settings = { ...d.settings, simSpeed: 1 };
      dr.readings = Object.fromEntries(Object.entries(d.readings).map(([k, rs]) => [k, rs.filter((r) => r[0] <= cut)]));
      dr.events = d.events.filter((e) => e.t <= cut);
      for (const t of dr.tanks) {
        t.device.lastSeen = Math.min(t.device.lastSeen, cut);
        const s = dr.sim[t.id];
        const last = dr.readings[t.id]?.at(-1);
        if (s) { s.lastEmit = Math.min(s.lastEmit, cut); if (last) s.levelL = levelFromDistance(t.geometry, last[1]).liters; }
      }
      return dr;
    });
    toast({ kind: 'info', title: 'Reloj sincronizado con la hora real' });
  }, [update, toast]);

  const testAlert = useCallback((id: string) => {
    const tk = ref.current.tanks.find((t) => t.id === id);
    if (!tk) return;
    withTank(id, (dr, _tk, now) => { dr.events = [...dr.events, { id: uid(), tankId: id, t: now, type: 'test', title: 'Alerta de prueba enviada', detail: 'Verificación de notificaciones en pantalla, sonido y push.' }]; });
    handleAlerts([{ tankId: id, kind: 'critical', title: `ALERTA DE PRUEBA · ${tk.name}`, detail: 'Así se verá una alerta de nivel crítico. Ninguna acción es necesaria.' }]);
  }, [withTank, handleAlerts]);

  const setValidation = useCallback((id: string, rows: ValidationRow[]) => update((d) => ({ ...d, validations: { ...d.validations, [id]: rows } })), [update]);

  const setNotifications = useCallback((id: string, n: Partial<Notifications>) => {
    update((d) => ({ ...d, tanks: d.tanks.map((t) => (t.id === id ? { ...t, notifications: { ...t.notifications, ...n } } : t)) }));
  }, [update]);

  const value: Ctx = {
    data, now, user, myTanks, active,
    tab, setTab, view, setView, wizardOpen, setWizardOpen, simOpen, setSimOpen,
    toasts, toast, dismissToast, alarm, dismissAlarm: () => setAlarm(null), pingAt, cloud,
    register, login, demoLogin, logout,
    addTank, updateTank, deleteTank, setActive, setSettings,
    ping, setIntervalSec, syncBuffer, reboot, setPump,
    setDistance, runScenario, resetClock, resetDemo, testAlert, setValidation, setNotifications,
  };
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export function useApp() {
  const c = useContext(AppCtx);
  if (!c) throw new Error('useApp fuera de AppProvider');
  return c;
}
