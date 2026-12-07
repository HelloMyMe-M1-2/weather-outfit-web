import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { activeSchedule, canGiveFeedback, currentWarmth, defaults, recordFeedback, setDaySeen } from '../src/preferences.ts';
import type { Preferences } from '../src/preferences.ts';
import { selectedTrips } from '../src/outings.ts';
import { findPosition, localArea } from '../src/geolocation.ts';
import { recommend } from '../src/recommendation.ts';
import { dateKey, fetchForecast, isNight, placeKey, shiftDay } from '../src/weather.ts';
import type { ForecastHour } from '../src/weather.ts';

const day = '2026-12-07';
const trips = [{ name: '출근', time: '08:30' }, { name: '퇴근', time: '18:00' }];

function hour(time: string, feelsLike: number, changes: Partial<ForecastHour> = {}): ForecastHour {
  return { time, feelsLike, code: 0, rainChance: 0, wind: 0, humidity: 55, sunshine: 0, ...changes };
}

test('uses the Seoul calendar across midnight and year boundaries', () => {
  assert.equal(dateKey(new Date('2026-12-31T15:00:00Z')), '2027-01-01');
  assert.equal(shiftDay('2027-01-01', -1), '2026-12-31');
});

test('matches target dates and times, selects clothing and background independently', () => {
  const result = recommend([
    hour('2026-12-06T08:00', 22), hour('2026-12-06T18:00', 22),
    hour(`${day}T08:00`, 3, { sunshine: 800 }), hour(`${day}T18:00`, 7),
  ], day, trips, 0);
  assert.ok(result);
  assert.equal(result.backdrop, 'sunlight');
  assert.equal(result.outfit.asset, 'wind');
  assert.equal(result.outfit.outer, '숏패딩');
  assert.equal(result.outfit.accessory, '목도리');
  assert.deepEqual(result.alerts, ['어제보다 쌀쌀해요']);
  assert.equal(result.periods[0].forecast?.feelsLike, 3);
});

test('shows the umbrella on the winter character and in the recommendation without dropping winter layers', () => {
  const result = recommend([
    hour(`${day}T08:00`, 5), hour(`${day}T18:00`, 7, { code: 61 }),
  ], day, trips, 0);
  assert.equal(result?.outfit.asset, 'winter-rain');
  assert.equal(result?.outfit.outer, '숏패딩');
  assert.match(result?.outfit.headline ?? '', /우산/);
  assert.match(result?.outfit.accessory ?? '', /우산/);
  assert.equal(result?.backdrop, 'rain');
  assert.deepEqual(result?.alerts, ['퇴근길 비']);
  assert.equal(readFileSync(new URL('../public/assets/character/character-winter-rain.webp', import.meta.url)).subarray(8, 12).toString(), 'WEBP');
});

test('uses the rain probability for the hour of the trip and picks a snow background', () => {
  const result = recommend([
    hour(`${day}T08:00`, 20), hour(`${day}T09:00`, 20, { rainChance: 70 }),
    hour(`${day}T18:00`, 20, { rainChance: 90 }), hour(`${day}T19:00`, 20),
  ], day, trips, 0);
  assert.deepEqual(result?.alerts, ['출근길 비']);
  assert.equal(result?.outfit.asset, 'rain');
  const snow = recommend([hour(`${day}T08:00`, 1, { code: 71 })], day, trips, 0);
  assert.equal(snow?.backdrop, 'snow');
  assert.equal(snow?.outfit.asset, 'wind');
  assert.deepEqual(snow?.alerts, ['눈길 주의']);
  const lateTrip = recommend([hour(`${day}T23:00`, 17), hour('2026-12-08T00:00', 17, { rainChance: 70 })], day, [{ name: '퇴근', time: '23:30' }], 0);
  assert.deepEqual(lateTrip?.alerts, ['퇴근길 비']);
});

test('uses a real bundled character for each threshold and leaves missing periods explicit', () => {
  for (const [temperature, asset] of [[6, 'wind'], [7, 'default'], [14, 'default'], [15, 'humidity'], [21, 'humidity'], [22, 'sunlight']] as const) {
    const result = recommend([hour(`${day}T08:00`, temperature)], day, trips, 0);
    assert.equal(result?.outfit.asset, asset);
    assert.equal(result?.periods[1].forecast, null);
    assert.equal(readFileSync(new URL(`../public/assets/character/character-${asset}.webp`, import.meta.url)).subarray(8, 12).toString(), 'WEBP');
  }
  assert.equal(recommend([hour('2026-12-06T08:00', 4)], day, trips, 0), null);
});

test('applies feedback once, on the following Seoul day, without altering forecast numbers', () => {
  const settings = setDaySeen(defaults, shiftDay(day, -1));
  assert.equal(canGiveFeedback(settings, day), true);
  const voted = recordFeedback(settings, day, 'cold');
  assert.equal(recordFeedback(voted, day, 'hot'), voted);
  assert.equal(currentWarmth(voted, day), 0);
  assert.equal(currentWarmth(voted, '2026-12-08'), 1);
  const result = recommend([hour(`${day}T08:00`, 7)], day, trips, currentWarmth(voted, '2026-12-08'));
  assert.equal(result?.outfit.asset, 'wind');
  assert.equal(result?.periods[0].forecast?.feelsLike, 7);
});

test('uses the coldest sample inside the selected blocks and checks rain throughout each block', () => {
  const trips = selectedTrips({ ...defaults, outingBlocks: ['evening'] });
  const result = recommend([
    hour(`${day}T18:00`, 14), hour(`${day}T19:00`, 10), hour(`${day}T20:00`, 6),
    hour(`${day}T21:00`, 9), hour(`${day}T22:00`, 11, { rainChance: 80 }),
  ], day, trips, 0);
  assert.equal(result?.periods[0].forecast?.feelsLike, 6);
  assert.deepEqual(result?.alerts, ['저녁에 비', '시간대별 차이가 커요']);
  assert.equal(result?.outfit.asset, 'winter-rain');
});

test('expires a today-only schedule at Seoul midnight and keeps the daily schedule', () => {
  const settings: Preferences = { ...defaults, todaySchedule: { day, value: { ...defaults, outingBlocks: ['night'] } } };
  assert.deepEqual(selectedTrips(activeSchedule(settings, day)).map(({ name }) => name), ['밤']);
  assert.deepEqual(selectedTrips(activeSchedule(settings, shiftDay(day, 1))).map(({ name }) => name), ['출근', '퇴근']);
});

test('changes the scene at the selected region sunset in Seoul time', () => {
  const forecast = { location: 'seoul' as const, fetchedAt: '', hours: [], daylight: { sunrise: `${day}T07:33`, sunset: `${day}T17:14` } };
  assert.equal(isNight(forecast, new Date(`${day}T08:13:00Z`)), false);
  assert.equal(isNight(forecast, new Date(`${day}T08:14:00Z`)), true);
});

test('uses rounded current coordinates for the forecast and retains a separate manual region key', async (context) => {
  const area = localArea(35.179345, 129.075634);
  assert.deepEqual(area, { latitude: 35.18, longitude: 129.08 });
  assert.notEqual(placeKey(area), placeKey('busan'));
  const time = `${dateKey(new Date())}T08:00`;
  const fetch = context.mock.method(globalThis, 'fetch', async (request: URL) => {
    assert.equal(request.searchParams.get('latitude'), '35.18');
    assert.equal(request.searchParams.get('longitude'), '129.08');
    return Response.json({ hourly: { time: [time], apparent_temperature: [14], weather_code: [0] } });
  });
  const forecast = await fetchForecast(area);
  assert.equal(forecast.location, '35.18,129.08');
  assert.equal(forecast.hours[0].feelsLike, 14);
  assert.equal(fetch.mock.callCount(), 1);
});

test('explicit location lookup retries once with high accuracy after an unavailable position', async () => {
  const attempts: PositionOptions[] = [];
  const provider: Pick<Geolocation, 'getCurrentPosition'> = {
    getCurrentPosition(callback, reject, options) {
      attempts.push(options ?? {});
      if (attempts.length === 1) reject?.({ code: 2 } as GeolocationPositionError);
      else callback({ coords: { latitude: 37.556, longitude: 126.9044 } } as GeolocationPosition);
    },
  };
  assert.deepEqual(await findPosition(provider, true), { area: { latitude: 37.56, longitude: 126.9 } });
  assert.deepEqual(attempts.map(({ enableHighAccuracy }) => enableHighAccuracy), [false, true]);
});

test('distinguishes a permission refusal from a timeout and avoids repeated automatic lookups', async () => {
  for (const [code, retry, expected] of [[1, true, 'denied'], [3, false, 'timeout']] as const) {
    let calls = 0;
    const provider: Pick<Geolocation, 'getCurrentPosition'> = {
      getCurrentPosition(_callback, reject) { calls += 1; reject?.({ code } as GeolocationPositionError); },
    };
    assert.deepEqual(await findPosition(provider, retry), { failure: expected });
    assert.equal(calls, 1);
  }
});
