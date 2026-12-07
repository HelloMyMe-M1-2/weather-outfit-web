import { fetchForecast, locations } from '../src/weather.ts';

const secret = process.env.PUSH_DISPATCH_KEY;
if (!secret) throw new Error('Missing PUSH_DISPATCH_KEY');
const endpoint = 'https://hmm-weather-qa.bloomingglint4.chatgpt.site/api/push/dispatch';
const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' };

async function dispatchRequest(method, forecasts) {
  const response = await fetch(endpoint, {
    method, headers, body: forecasts && JSON.stringify({ forecasts }), signal: AbortSignal.timeout(110_000),
  });
  if (!response.ok) throw new Error(`Dispatch ${method} HTTP ${response.status}`);
  return response.json();
}

const due = await dispatchRequest('GET');
const forecasts = {};
if (process.env.PUSH_VERIFY_FORECAST === 'true' && !due.locations.length) {
  await fetchForecast('mangwon', AbortSignal.timeout(10_000));
  console.log('Open-Meteo forecast check passed');
}
await Promise.all(due.locations.map(async (location) => {
  if (!Object.hasOwn(locations, location)) throw new Error('Unknown notification location');
  try { forecasts[location] = await fetchForecast(location, AbortSignal.timeout(10_000)); }
  catch { console.error(`Forecast unavailable for ${location}`); }
}));

const result = await dispatchRequest('POST', forecasts);
console.log(JSON.stringify(result));
if (result.failed) process.exitCode = 1;
