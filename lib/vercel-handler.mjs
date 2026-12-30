import { makeHandler, authorized } from './adapter.mjs';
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
  const config = () => ({
    sid: String(env.TWILIO_ACCOUNT_SID ?? '').trim(),
    auth: String(env.TWILIO_AUTH_TOKEN ?? '').trim(),
    from: String(env.TWILIO_FROM_NUMBER ?? '').trim(),
    allowed: indianPhone(env.DRIVEGO_SMS_TEST_TO)
  });
  const valid = ({sid,auth,from,allowed}) => /^AC[a-fA-F0-9]{32}$/.test(sid) && /^[a-fA-F0-9]{32}$/.test(auth) && /^\+[1-9]\d{7,14}$/.test(from) && !!allowed;
  const reply = (data, status = 200) => new Response(JSON.stringify(data), {
    status, headers: {'content-type':'application/json; charset=utf-8','cache-control':'no-store'}
  });
  // Authenticated, read-only diagnostic. Does not send a message or create a booking.
  async function check(req) {
    if (!authorized(req, env.ADMIN_PASSWORD)) return reply({error:'Admin access denied'},401);
    const c = config();
    const result = {
      sidFormatOK: /^AC[a-fA-F0-9]{32}$/.test(c.sid),
      tokenFormatOK: /^[a-fA-F0-9]{32}$/.test(c.auth),
      senderFormatOK: /^\+[1-9]\d{7,14}$/.test(c.from),
      testRecipientFormatOK: !!c.allowed,
      twilioAuthHTTP: null, todayAttempts: null, todayTestBookings: null
    };
    try {
      const db = await dbFactory();
      const day = new Date().toISOString().slice(0,10);
      const table = await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name='drivego_sms_demo_attempts'").all();
      if (table.results.length) {
        const count = await db.prepare('SELECT COUNT(*) AS n FROM drivego_sms_demo_attempts WHERE day = ?').bind(day).all();
        result.todayAttempts = Number(count.results[0].n);
      } else result.todayAttempts = 0;
      if (c.allowed) {
        const n = c.allowed.slice(-10);
        const bookings = await db.prepare("SELECT COUNT(*) AS n FROM bookings WHERE date(created_at)=? AND replace(replace(replace(phone,'+',''),' ',''),'-','') IN (?,?)").bind(day,n,'91'+n).all();
        result.todayTestBookings = Number(bookings.results[0].n);
      }
    } catch {result.databaseCheck = 'unavailable';}
    if (result.sidFormatOK && result.tokenFormatOK) {
      try {
        const auth = await send('https://api.twilio.com/2010-04-01/Accounts/'+c.sid+'.json',{
          method:'GET',headers:{Authorization:'Basic '+Buffer.from(c.sid+':'+c.auth).toString('base64')},signal:AbortSignal.timeout(7000)
        });
        result.twilioAuthHTTP = auth.status;
      } catch {result.twilioAuthHTTP = 'network_error';}
    }
    return reply(result);
  }
  return async (req) => {
    if (path === '/api/admin' && req.method === 'GET' && new URL(req.url).searchParams.get('sms_check') === '1') return check(req);
    const response = await base(req);
    if (path !== '/api/bookings' || req.method !== 'POST' || response.status !== 201) return response;

    const {sid,auth,from,allowed} = config();
    if (!valid({sid,auth,from,allowed})) {console.info('DriveGo SMS skipped: missing or invalid configuration'); return response;}

    let smsNotification = 'not_sent';
    try {
      const booking = await response.clone().json();
      const db = await dbFactory();
      // Use the number from the successfully stored booking, not a separate request parameter.
      const { results } = await db.prepare('SELECT phone FROM bookings WHERE id = ?').bind(booking.id).all();
      const to = indianPhone(results[0]?.phone);
      if (to !== allowed) {console.info('DriveGo SMS skipped: not the verified demo recipient'); return response;}

      // Persistent, atomic limit: maximum 2 attempts per UTC day across this demo.
      // Reserve an attempt BEFORE calling the provider. Never retry automatically.
      await db.prepare('CREATE TABLE IF NOT EXISTS drivego_sms_demo_attempts (booking_id TEXT PRIMARY KEY, day TEXT NOT NULL)').run();
      const day = new Date().toISOString().slice(0, 10);
      const reserved = await db.prepare('INSERT OR IGNORE INTO drivego_sms_demo_attempts (booking_id, day) SELECT ?, ? WHERE (SELECT COUNT(*) FROM drivego_sms_demo_attempts WHERE day = ?) < 2').bind(booking.id, day, day).run();
      if (!reserved.meta.changes) {smsNotification = 'demo_limit'; console.info('DriveGo SMS skipped: daily demo attempt limit');}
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
        if (!result.ok) {
          const detail = await result.json().catch(()=>null);
          const code = Number.isInteger(detail?.code) ? detail.code : 'unknown';
          console.warn('DriveGo SMS request rejected; HTTP ' + result.status + ', Twilio code ' + code);
        } else console.info('DriveGo SMS accepted by provider; delivery not yet confirmed');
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
