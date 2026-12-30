import { makeHandler } from './adapter.mjs';
import { getDatabase } from './database.mjs';

// Demo only: send to the one verified number the owner has opted in to.
// Enter the same number in the booking form. All other bookings remain normal.
function indianPhone(value) {
  const raw = String(value ?? '').trim().replace(/[\s-]/g, '');
  if (/^[6-9]\d{9}$/.test(raw)) return '+91' + raw;
  if (/^\+91[6-9]\d{9}$/.test(raw)) return raw;
  if (/^91[6-9]\d{9}$/.test(raw)) return '+' + raw;
  return null;
}

export function makeBookingSmsHandler(path, dbFactory, env = process.env, send = globalThis.fetch) {
  const base = makeHandler(path, dbFactory, () => env.ADMIN_PASSWORD);
  return async (req) => {
    const response = await base(req);
    if (path !== '/api/bookings' || req.method !== 'POST' || response.status !== 201) return response;

    const sid = env.TWILIO_ACCOUNT_SID;
    const auth = env.TWILIO_AUTH_TOKEN;
    const from = env.TWILIO_FROM_NUMBER;
    const allowed = indianPhone(env.DRIVEGO_SMS_TEST_TO);
    if (!sid || !auth || !from || !allowed || !/^AC[a-fA-F0-9]{32}$/.test(sid) || !/^\+[1-9]\d{7,14}$/.test(from)) return response;

    let smsNotification = 'not_sent';
    try {
      const booking = await response.clone().json();
      const db = await dbFactory();
      // Use the number from the successfully stored booking, not a separate request parameter.
      const { results } = await db.prepare('SELECT phone FROM bookings WHERE id = ?').bind(booking.id).all();
      const to = indianPhone(results[0]?.phone);
      if (to !== allowed) return response;

      // Persistent, atomic limit: maximum 2 attempts per UTC day across this demo.
      // Reserve an attempt BEFORE calling the provider. Never retry automatically.
      await db.prepare('CREATE TABLE IF NOT EXISTS drivego_sms_demo_attempts (booking_id TEXT PRIMARY KEY, day TEXT NOT NULL)').run();
      const day = new Date().toISOString().slice(0, 10);
      const reserved = await db.prepare('INSERT OR IGNORE INTO drivego_sms_demo_attempts (booking_id, day) SELECT ?, ? WHERE (SELECT COUNT(*) FROM drivego_sms_demo_attempts WHERE day = ?) < 2').bind(booking.id, day, day).run();
      if (!reserved.meta.changes) smsNotification = 'demo_limit';
      else {
        const data = new URLSearchParams({
          From: from,
          To: to,
          Body: 'DriveGo: Your booking request ' + booking.id + ' has been received. Status: Pending. Estimated amount: INR ' + booking.amount + '.'
        });
        const result = await send('https://api.twilio.com/2010-04-01/Accounts/' + sid + '/Messages.json', {
          method: 'POST',
          headers: {
            Authorization: 'Basic ' + Buffer.from(sid + ':' + auth).toString('base64'),
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: data,
          signal: AbortSignal.timeout(7000)
        });
        smsNotification = result.ok ? 'accepted_by_provider' : 'not_sent';
        if (!result.ok) console.warn('DriveGo SMS request rejected; HTTP ' + result.status);
      }
      return new Response(JSON.stringify({ ...booking, smsNotification }), {
        status: response.status, headers: response.headers
      });
    } catch {
      // A notification problem must not undo a booking that is already saved.
      console.warn('DriveGo SMS notification could not be completed.');
      return response;
    }
  };
}

export const handler = path => ({ fetch: makeBookingSmsHandler(path, getDatabase) });
