import { buildPushPayload } from '@block65/webcrypto-web-push';
import type { PushSubscription } from '@block65/webcrypto-web-push';
import { blockIds, selectedTrips } from '../src/outings.ts';
import type { OutingSchedule } from '../src/outings.ts';
import { notificationTimes } from '../src/push.ts';
import type { PushNotice, PushProfile, PushSettings } from '../src/push.ts';
import { recommend } from '../src/recommendation.ts';
import { dateKey, isNight, locations, TIME_ZONE } from '../src/weather.ts';
import type { Forecast, ForecastHour, LocationId } from '../src/weather.ts';

interface Statement {
  bind(...values: (string | number | null)[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
}

export interface PushEnv {
  DB?: { prepare(query: string): Statement };
  PUSH_PUBLIC_KEY?: string;
  PUSH_PRIVATE_KEY?: string;
  PUSH_SUBJECT?: string;
  PUSH_DISPATCH_KEY?: string;
}

interface Device {
  id: string;
  subscription: string;
  location: LocationId;
  send_time: string;
  profile: string;
}

const seoulTime = new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const format = /^\d{4}-\d{2}-\d{2}$/;
const timeFormat = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const randomId = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/;
const tokenFormat = /^[A-Za-z0-9_-]{43}$/;
const minute = 60_000;
const pushHosts = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];
const privateHeaders = { 'Cache-Control': 'no-store' };

function json(value: unknown, status = 200) {
  return Response.json(value, { status, headers: privateHeaders });
}

function fail(status: number, error: string) {
  return json({ error }, status);
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function parseSchedule(value: unknown): OutingSchedule | null {
  const data = record(value);
  if (!data || typeof data.departure !== 'string' || typeof data.returnTime !== 'string'
    || !timeFormat.test(data.departure) || !timeFormat.test(data.returnTime)) return null;
  const { departure, returnTime, outingBlocks } = data;
  if (outingBlocks === undefined) return { departure, returnTime };
  if (!Array.isArray(outingBlocks) || !outingBlocks.length || !outingBlocks.every((id) => blockIds.includes(id))
    || new Set(outingBlocks).size !== outingBlocks.length) return null;
  return { departure, returnTime, outingBlocks };
}

function within(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= limit;
}

function parseProfile(value: unknown): PushProfile | null {
  const data = record(value);
  const daily = parseSchedule(data?.daily);
  if (!data || !daily || !within(data.warmth, 4)) return null;
  const profile: PushProfile = { daily, warmth: data.warmth };
  if (data.today !== undefined) {
    const today = record(data.today);
    const schedule = parseSchedule(today?.value);
    if (!today || typeof today.day !== 'string' || !format.test(today.day) || !schedule) return null;
    profile.today = { day: today.day, value: schedule };
  }
  if (data.feedback !== undefined) {
    const feedback = record(data.feedback);
    if (!feedback || typeof feedback.day !== 'string' || !format.test(feedback.day)
      || !within(feedback.before, 3) || !within(feedback.after, 3)) return null;
    profile.feedback = { day: feedback.day, before: feedback.before, after: feedback.after };
  }
  return profile;
}

function parseSubscription(value: unknown): PushSubscription | null {
  const data = record(value);
  const keys = record(data?.keys);
  if (!data || typeof data.endpoint !== 'string' || data.endpoint.length > 2048
    || typeof keys?.auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(keys.auth)
    || typeof keys.p256dh !== 'string' || !/^B[A-Za-z0-9_-]{86}$/.test(keys.p256dh)) return null;
  const endpoint = URL.parse(data.endpoint);
  if (!endpoint || endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password || endpoint.hash
    || !pushHosts.some((host) => endpoint.hostname === host || endpoint.hostname.endsWith(`.${host}`))) return null;
  return { endpoint: endpoint.href, keys: { auth: keys.auth, p256dh: keys.p256dh }, expirationTime: null };
}

async function readBody(request: Request, limit = 8192): Promise<Record<string, unknown> | null> {
  if (request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  let size = 0;
  let body = '';
  const decoder = new TextDecoder();
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.length;
      if (size > limit) { await reader.cancel(); return null; }
      body += decoder.decode(part.value, { stream: true });
    }
    return record(JSON.parse(body + decoder.decode()));
  } catch { return null; }
}

async function deviceId(token: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function forecastHour(value: unknown): value is ForecastHour {
  const hour = record(value);
  return Boolean(hour && typeof hour.time === 'string' && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):00$/.test(hour.time)
    && typeof hour.feelsLike === 'number' && Number.isFinite(hour.feelsLike) && within(hour.code, 99)
    && [hour.rainChance, hour.wind, hour.humidity, hour.sunshine].every((field) => field === null || (typeof field === 'number' && Number.isFinite(field))));
}

function parseForecast(value: unknown, location: LocationId, now: Date): Forecast | null {
  const data = record(value);
  if (!data || data.location !== location || typeof data.fetchedAt !== 'string'
    || !Array.isArray(data.hours) || data.hours.length > 72 || !data.hours.every(forecastHour)) return null;
  const age = now.getTime() - Date.parse(data.fetchedAt);
  if (!Number.isFinite(age) || age < -5 * minute || age > 30 * minute) return null;
  if (!data.hours.some(({ time }) => time.startsWith(dateKey(now)))) return null;
  const daylight = record(data.daylight);
  return {
    location, fetchedAt: data.fetchedAt, hours: data.hours,
    daylight: typeof daylight?.sunrise === 'string' && typeof daylight.sunset === 'string'
      ? { sunrise: daylight.sunrise, sunset: daylight.sunset } : undefined,
  };
}

function settingsOf(device: Device): PushSettings {
  return { time: device.send_time, location: device.location };
}

function snapshot(device: Device, forecast: Forecast, now: Date): PushNotice | null {
  const day = dateKey(now);
  const profile = JSON.parse(device.profile) as PushProfile;
  const schedule = profile.today?.day === day ? profile.today.value : profile.daily;
  const feedback = profile.feedback;
  const warmth = profile.warmth + (feedback ? feedback.day < day ? feedback.after : feedback.before : 0);
  const result = recommend(forecast.hours, day, selectedTrips(schedule), warmth);
  if (!result || result.periods.some((period) => !period.forecast)) return null;
  return {
    day, location: device.location, night: isNight(forecast, now),
    outfit: result.outfit, alerts: result.alerts, backdrop: result.backdrop, condition: result.condition,
    periods: result.periods.map(({ name, time, endTime, forecast, rain }) => ({ name, time, endTime, feelsLike: forecast?.feelsLike ?? null, rain })),
  };
}

type ReadyEnv = Required<Omit<PushEnv, 'PUSH_DISPATCH_KEY'>> & Pick<PushEnv, 'PUSH_DISPATCH_KEY'>;
type Outcome = 'sent' | 'invalid' | 'retry';

async function send(env: ReadyEnv, device: Device, notice: PushNotice, now: Date, test: boolean): Promise<Outcome> {
  const id = crypto.randomUUID();
  const subscription = JSON.parse(device.subscription) as PushSubscription;
  const payload = await buildPushPayload({
    data: {
      title: test ? 'HMM · 테스트 알림' : `HMM · ${locations[notice.location].name} 오늘의 옷차림`,
      body: [notice.outfit.headline, ...notice.alerts].join(' · '),
      url: `/?notice=${id}`,
    },
    options: { ttl: test ? 300 : 1800, urgency: 'normal' },
  }, subscription, { subject: env.PUSH_SUBJECT, publicKey: env.PUSH_PUBLIC_KEY, privateKey: env.PUSH_PRIVATE_KEY });
  await env.DB.prepare('INSERT INTO push_notices (id, payload, expires_at) VALUES (?, ?, ?)')
    .bind(id, JSON.stringify(notice), now.getTime() + 48 * 60 * minute).run();
  // If the network drops after a push gateway accepts a request, keep the claim.
  const response = await fetch(subscription.endpoint, {
    ...payload, redirect: 'manual', signal: AbortSignal.timeout(8_000),
  });
  await response.body?.cancel();
  if (response.ok) return 'sent';
  await env.DB.prepare('DELETE FROM push_notices WHERE id = ?').bind(id).run();
  if (response.status === 404 || response.status === 410) {
    await env.DB.prepare('DELETE FROM push_devices WHERE id = ? AND subscription = ?').bind(device.id, device.subscription).run();
    return 'invalid';
  }
  return 'retry';
}

async function dueDevices(db: ReadyEnv['DB'], now: Date) {
  const day = dateKey(now);
  const until = seoulTime.format(now);
  const since = seoulTime.format(new Date(now.getTime() - 45 * minute));
  const { results } = await db.prepare(
    `SELECT * FROM push_devices WHERE send_time BETWEEN ? AND ?
       AND strftime('%Y-%m-%dT%H:%M', enabled_at / 1000, 'unixepoch', '+9 hours') < (? || 'T' || send_time)
       AND (sent_day IS NULL OR sent_day < ?) ORDER BY send_time, id LIMIT 25`,
  ).bind(since, until, day, day).all<Device>();
  return results;
}

async function dispatch(env: ReadyEnv, now: Date, devices: Device[], supplied: Record<string, unknown>) {
  const day = dateKey(now);
  await env.DB.prepare('DELETE FROM push_notices WHERE expires_at <= ?').bind(now.getTime()).run();
  const forecasts = new Map<LocationId, Forecast | null>();
  let sent = 0;
  let failed = 0;

  for (const device of devices) {
    let claim = false;
    try {
      if (!forecasts.has(device.location)) {
        forecasts.set(device.location, parseForecast(supplied[device.location], device.location, now));
      }
      const forecast = forecasts.get(device.location);
      const notice = forecast && snapshot(device, forecast, now);
      if (!notice) { failed++; continue; }
      const result = await env.DB.prepare(
        'UPDATE push_devices SET sent_day = ? WHERE id = ? AND send_time = ? AND location = ? AND profile = ? AND subscription = ? AND (sent_day IS NULL OR sent_day < ?)',
      ).bind(day, device.id, device.send_time, device.location, device.profile, device.subscription, day).run();
      claim = result.meta.changes > 0;
      if (!claim) continue;
      const outcome = await send(env, device, notice, now, false);
      if (outcome === 'sent') sent++;
      if (outcome === 'retry') {
        await env.DB.prepare('UPDATE push_devices SET sent_day = NULL WHERE id = ? AND sent_day = ?').bind(device.id, day).run();
        failed++;
      }
    } catch {
      failed++;
      console.error(claim ? 'HMM push outcome unavailable' : 'HMM forecast or claim unavailable');
    }
  }
  return { sent, failed, scanned: devices.length };
}

export async function pushApi(request: Request, env: PushEnv, now = new Date()): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (!env.DB || !env.PUSH_PUBLIC_KEY || !env.PUSH_PRIVATE_KEY || !env.PUSH_SUBJECT) return fail(503, 'unavailable');
  const ready: ReadyEnv = { ...env, DB: env.DB, PUSH_PUBLIC_KEY: env.PUSH_PUBLIC_KEY, PUSH_PRIVATE_KEY: env.PUSH_PRIVATE_KEY, PUSH_SUBJECT: env.PUSH_SUBJECT };
  const db = ready.DB;
  const token = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/)?.[1] ?? '';
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return fail(403, 'origin');

  if (path === '/api/push/config' && method === 'GET') return json({ publicKey: ready.PUSH_PUBLIC_KEY });
  if (path === '/api/push/notice' && method === 'GET') {
    const id = url.searchParams.get('id') ?? '';
    if (!randomId.test(id)) return fail(404, 'not_found');
    const item = await db.prepare('SELECT payload FROM push_notices WHERE id = ? AND expires_at > ?')
      .bind(id, now.getTime()).first<{ payload: string }>();
    return item ? json(JSON.parse(item.payload)) : fail(404, 'not_found');
  }
  if (path === '/api/push/dispatch' && (method === 'GET' || method === 'POST')) {
    if (!env.PUSH_DISPATCH_KEY || token !== env.PUSH_DISPATCH_KEY) return fail(401, 'unauthorized');
    const devices = await dueDevices(db, now);
    if (method === 'GET') return json({ locations: [...new Set(devices.map(({ location }) => location))] });
    const supplied = record((await readBody(request, 128 * 1024))?.forecasts);
    if (!supplied) return fail(400, 'invalid_forecasts');
    return json(await dispatch(ready, now, devices, supplied));
  }
  if (!tokenFormat.test(token)) return fail(401, 'unauthorized');
  const id = await deviceId(token);
  const device = await db.prepare('SELECT * FROM push_devices WHERE id = ?').bind(id).first<Device>();
  if (path === '/api/push/settings') {
    if (method === 'GET') return json(device ? settingsOf(device) : null);
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM push_devices WHERE id = ?').bind(id).run();
      return json(null);
    }
    if (method === 'PUT' || method === 'PATCH') {
      const data = await readBody(request);
      const profile = parseProfile(data?.profile);
      if (!data || !profile) return fail(400, 'invalid_profile');
      if (method === 'PATCH') {
        await db.prepare('UPDATE push_devices SET profile = ? WHERE id = ?').bind(JSON.stringify(profile), id).run();
        return json(null);
      }

      const subscription = parseSubscription(data.subscription);
      const location = data.location;
      const time = data.time;
      if (!subscription || typeof location !== 'string' || !Object.hasOwn(locations, location)
        || typeof time !== 'string' || !notificationTimes.includes(time)) return fail(400, 'invalid_settings');
      const saved = await db.prepare(
        `INSERT INTO push_devices (id, endpoint, subscription, location, send_time, profile, enabled_at)
         SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM push_devices WHERE endpoint = ? AND id <> ?)
         ON CONFLICT (id) DO UPDATE SET endpoint = excluded.endpoint, subscription = excluded.subscription, location = excluded.location,
             send_time = excluded.send_time, profile = excluded.profile,
             enabled_at = CASE WHEN push_devices.send_time = excluded.send_time THEN push_devices.enabled_at ELSE excluded.enabled_at END
`,
      ).bind(id, subscription.endpoint, JSON.stringify(subscription), location, time, JSON.stringify(profile), now.getTime(), subscription.endpoint, id).run();
      return saved.meta.changes ? json({ location, time }) : fail(409, 'subscription_conflict');
    }
  }
  if (path === '/api/push/test' && method === 'POST') {
    if (!device) return fail(404, 'not_found');
    const forecast = parseForecast((await readBody(request, 16 * 1024))?.forecast, device.location, now);
    if (!forecast) return fail(400, 'invalid_forecast');
    const result = await db.prepare('UPDATE push_devices SET last_test_at = ? WHERE id = ? AND last_test_at < ?')
      .bind(now.getTime(), id, now.getTime() - 30_000).run();
    if (!result.meta.changes) return fail(429, 'slow_down');
    try {
      const notice = snapshot(device, forecast, now);
      if (!notice) return fail(503, 'forecast');
      const outcome = await send(ready, device, notice, now, true);
      if (outcome === 'invalid') return fail(410, 'expired');
      if (outcome === 'retry') return fail(502, 'push_service');
      return json({ accepted: true });
    } catch (error) {
      console.error('HMM test push unavailable', error instanceof Error ? error.name : 'UnknownError');
      return fail(503, 'unavailable');
    }
  }
  return fail(404, 'not_found');
}
