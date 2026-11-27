// Low-stock push notifications. Every morning the partners' phones get one
// summary of the flavors running low, in the general stock and at each point
// of sale. Phones sign up from Ajustes → Avisos de stock, which saves a Web Push
// subscription in `pushSubscriptions`.

import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { setGlobalOptions } from 'firebase-functions/options';
import { defineSecret } from 'firebase-functions/params';
import { onSchedule } from 'firebase-functions/scheduler';
import { onCall, HttpsError } from 'firebase-functions/https';
import * as webpush from 'web-push';
import { LOW_STOCK_AT, lowStockReport, reportMessage } from './low-stock.js';

initializeApp();
const db = getFirestore();
setGlobalOptions({ region: 'us-central1', maxInstances: 2 });

// The public half lives in src/lib/push.js; the private half is a Firebase secret.
const VAPID_PUBLIC_KEY = 'BP7XZwV7WqOlBXoorVshxUagfpUQ9ekFodMff0Ewi-UhjETpboNrsIS4lVYgg_ABorjQxFFGvOV3qQwRw5ompS4';
const VAPID_PRIVATE_KEY = defineSecret('VAPID_PRIVATE_KEY');
const TIME_ZONE = 'America/Costa_Rica';

async function currentReport() {
  const [products, stock, locations, settings] = await Promise.all([
    db.collection('products').orderBy('order').get(),
    db.doc('config/stock').get(),
    db.collection('locations').orderBy('createdAt').get(),
    db.doc('config/settings').get(),
  ]);
  return lowStockReport({
    products: products.docs.map(d => ({ ...d.data(), id: d.id })),
    stock: stock.data() || {},
    locations: locations.docs.map(d => d.data()),
    lowAt: settings.data()?.lowStockAt ?? LOW_STOCK_AT,
  });
}

// Sends to every saved phone (or only `uid`'s) and forgets the ones the push
// service says are gone (app deleted, notifications turned off).
async function sendToPhones(message, uid) {
  let query = db.collection('pushSubscriptions');
  if (uid) query = query.where('uid', '==', uid);
  const subs = await query.get();
  webpush.setVapidDetails('https://frizo-orders.firebaseapp.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.value());
  const payload = JSON.stringify({ ...message, url: '/#products', tag: 'low-stock' });
  const results = await Promise.all(subs.docs.map(async (d) => {
    const { endpoint, keys } = d.data();
    try {
      await webpush.sendNotification({ endpoint, keys }, payload, { TTL: 12 * 60 * 60 });
      return true;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) await d.ref.delete();
      else logger.warn('Push failed', { email: d.data().email, status: err.statusCode, body: err.body });
      return false;
    }
  }));
  return { phones: subs.size, sent: results.filter(Boolean).length };
}

export const dailyStockAlert = onSchedule(
  { schedule: '0 8 * * *', timeZone: TIME_ZONE, secrets: [VAPID_PRIVATE_KEY] },
  async () => {
    const message = reportMessage(await currentReport());
    if (!message) { logger.info('Nothing low today'); return; }
    logger.info('Low stock alert', { ...message, ...(await sendToPhones(message)) });
  },
);

// "Enviar prueba" in Ajustes: today's summary, right now, to the caller's phones.
export const sendStockAlertNow = onCall({ secrets: [VAPID_PRIVATE_KEY] }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid || !(await db.doc(`admins/${uid}`).get()).exists) throw new HttpsError('permission-denied', 'Solo socios.');
  const message = reportMessage(await currentReport())
    || { title: 'Stock al día', body: 'Ningún sabor está bajo. Mañana a las 8 te aviso si cambia.' };
  return sendToPhones(message, uid);
});
