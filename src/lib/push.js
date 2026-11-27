// Signs this phone up for the daily low-stock notification (functions/index.js).
// Each phone is one doc in `pushSubscriptions`, keyed by a hash of its address.
import { doc, setDoc, deleteDoc } from 'firebase/firestore';
import { app, auth, db } from '@/firebase';

// The private half is the VAPID_PRIVATE_KEY secret on the Firebase functions.
const VAPID_PUBLIC_KEY = 'BP7XZwV7WqOlBXoorVshxUagfpUQ9ekFodMff0Ewi-UhjETpboNrsIS4lVYgg_ABorjQxFFGvOV3qQwRw5ompS4';

const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// Why notifications can't be turned on here, or null if they can.
export function pushBlocker() {
  if (isIOS() && !isInstalled()) return 'En iPhone, primero agregá Frizo a la pantalla de inicio (Compartir → Agregar a inicio) y abrilo desde ahí.';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'Este navegador no puede recibir avisos. En iPhone hace falta iOS 16.4 o más nuevo.';
  }
  if (Notification.permission === 'denied') {
    return 'Los avisos están bloqueados para Frizo. Activalos en los ajustes del teléfono y volvé a intentar.';
  }
  return null;
}

async function registration() {
  // The service worker only exists in the built app, not in `npm run dev`.
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise(resolve => setTimeout(() => resolve(null), 4000)),
  ]);
  if (!reg) throw new Error('La app todavía no terminó de instalarse. Cerrala, abrila de nuevo y volvé a intentar.');
  return reg;
}

async function docId(endpoint) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const urlBase64ToBytes = (s) => {
  const raw = atob((s + '='.repeat((4 - (s.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
};

// Whether this phone is signed up right now.
export async function isSubscribed() {
  if (pushBlocker() || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration();
  return !!(await reg?.pushManager.getSubscription());
}

export async function subscribe() {
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('No se dio permiso para los avisos.');
  }
  const reg = await registration();
  const sub = await reg.pushManager.getSubscription()
    || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(VAPID_PUBLIC_KEY) });
  const { endpoint, keys } = sub.toJSON();
  const user = auth.currentUser;
  // Awaited (unlike most writes) so the switch only turns on once the server has it.
  await setDoc(doc(db, 'pushSubscriptions', await docId(endpoint)), {
    endpoint, keys, uid: user?.uid || '', email: user?.email || '',
    device: navigator.userAgent, createdAt: new Date().toISOString(),
  });
}

export async function unsubscribe() {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await deleteDoc(doc(db, 'pushSubscriptions', await docId(sub.endpoint)));
  await sub.unsubscribe();
}

// Sends today's summary to this person's phones right away. The functions
// client is loaded on tap so it doesn't slow down opening the app.
export async function sendTest() {
  const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import('firebase/functions');
  const functions = getFunctions(app, 'us-central1');
  if (import.meta.env.VITE_USE_EMULATORS === 'true' && !functions.emulatorOrigin) connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  return (await httpsCallable(functions, 'sendStockAlertNow')()).data;
}
