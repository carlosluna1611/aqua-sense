/** Utilidades de plataforma: hash de contraseñas, sonido de alerta, notificaciones nativas, Supabase. */

export async function hashPass(email: string, pass: string): Promise<string> {
  const text = `aquasense:${email.toLowerCase().trim()}:${pass}`;
  try {
    if (crypto?.subtle) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    }
  } catch { /* contexto no seguro (http en LAN): usar respaldo */ }
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  return 'fb' + (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16);
}

let ctx: AudioContext | null = null;
export function beep(kind: 'alarm' | 'chime' = 'chime') {
  try {
    ctx = ctx ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    const notes = kind === 'alarm' ? [880, 660, 880, 660, 880] : [660, 990];
    notes.forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = kind === 'alarm' ? 'square' : 'sine';
      o.frequency.value = f;
      const t0 = ctx!.currentTime + i * (kind === 'alarm' ? 0.22 : 0.16);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(kind === 'alarm' ? 0.12 : 0.18, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
      o.connect(g).connect(ctx!.destination);
      o.start(t0); o.stop(t0 + 0.2);
    });
  } catch { /* sin audio */ }
}

export async function requestNotify(): Promise<NotificationPermission | 'unsupported'> {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') return Notification.requestPermission();
  return Notification.permission;
}

export function nativeNotify(title: string, body: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
      new Notification(title, { body, icon: '/icon.svg', tag: 'aquasense' });
    }
  } catch { /* algunos navegadores móviles sólo permiten notificar vía service worker */ }
}

export interface CloudRow { created_at: string; distance_cm: number; rssi?: number }

export async function fetchMeasurements(url: string, key: string, code: string, sinceIso: string): Promise<CloudRow[]> {
  const base = url.replace(/\/$/, '');
  const q = `${base}/rest/v1/measurements?select=created_at,distance_cm,rssi&device_code=eq.${encodeURIComponent(code)}&created_at=gt.${encodeURIComponent(sinceIso)}&order=created_at.asc&limit=500`;
  const res = await fetch(q, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`Supabase respondió ${res.status}`);
  return res.json();
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch { return false; }
  }
}
