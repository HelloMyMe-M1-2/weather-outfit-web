import { shiftDay } from './weather.ts';
import type { ForecastHour } from './weather.ts';

export type Feedback = 'cold' | 'fine' | 'hot';
export type Backdrop = 'clear' | 'wind' | 'sunlight' | 'rain' | 'humidity' | 'snow' | 'cloudy';

const outfits = {
  winter: { asset: 'wind', headline: '패딩에 목도리까지', outer: '숏패딩', top: null, accessory: '목도리' },
  winterRain: { asset: 'winter-rain', headline: '패딩에 우산까지', outer: '숏패딩', top: null, accessory: '목도리 · 우산' },
  rain: { asset: 'rain', headline: '방수 겉옷에 우산까지', outer: '방수 겉옷', top: null, accessory: '우산' },
  jacket: { asset: 'default', headline: '긴팔에 재킷 하나', outer: '가벼운 재킷', top: '긴팔', accessory: null },
  layers: { asset: 'humidity', headline: '긴팔에 얇은 겉옷', outer: '얇은 겉옷', top: '긴팔', accessory: null },
  summer: { asset: 'sunlight', headline: '반팔로 가볍게', outer: null, top: '반팔', accessory: '선글라스' },
} as const;

export interface Trip {
  name: string;
  time: string;
  endTime?: string;
}

export interface TripWeather extends Trip {
  forecast: ForecastHour | null;
  rain: boolean;
  observations: ForecastHour[];
}

function hourKey(day: string, hour: number): string {
  const hourDay = hour >= 24 ? shiftDay(day, 1) : day;
  return `${hourDay}T${String(hour % 24).padStart(2, '0')}:00`;
}

function coldest(samples: ForecastHour[]): ForecastHour | null {
  return samples.reduce<ForecastHour | null>((lowest, sample) => !lowest || sample.feelsLike < lowest.feelsLike ? sample : lowest, null);
}

function tripWeather(hours: Map<string, ForecastHour>, day: string, trip: Trip): TripWeather {
  const start = Number(trip.time.slice(0, 2));
  const end = trip.endTime ? Number(trip.endTime.slice(0, 2)) : start + 1;
  const hoursToCheck = end > start ? end - start : end + 24 - start;
  const observations: ForecastHour[] = [];
  let rain = false;
  for (let hour = start; hour < start + hoursToCheck; hour++) {
    const forecast = hours.get(hourKey(day, hour));
    if (!forecast) continue;
    observations.push(forecast);
    // Hourly precipitation probability describes the hour ending at the listed time.
    const probability = hours.get(hourKey(day, hour + 1))?.rainChance ?? null;
    rain ||= isRain(forecast, probability);
  }
  return { ...trip, forecast: coldest(observations), rain, observations };
}

const snowCodes = new Set([71, 73, 75, 77, 85, 86]);
const rainCodes = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

function isRain(hour: ForecastHour, rainChance: number | null): boolean {
  return rainCodes.has(hour.code) || (!snowCodes.has(hour.code) && (rainChance ?? 0) >= 55);
}

export function recommend(hours: ForecastHour[], day: string, trips: Trip[], warmth: number) {
  const hourly = new Map(hours.map((hour) => [hour.time, hour]));
  const periods = trips.map((trip) => tripWeather(hourly, day, trip));
  const samples = periods.flatMap(({ observations }) => observations);
  const worst = coldest(samples);
  if (!worst) return null;

  const warmest = Math.max(...samples.map((sample) => sample.feelsLike));
  const yesterdayKey = shiftDay(day, -1);
  const comparable = trips.map((trip) => tripWeather(hourly, yesterdayKey, trip).forecast);
  const yesterday = comparable.every((hour) => hour !== null)
    ? Math.min(...comparable.map((hour) => hour!.feelsLike))
    : null;
  const colder = yesterday !== null && periods.every(({ forecast }) => forecast !== null) && yesterday - worst.feelsLike >= 4;
  const rain = periods.filter((period) => period.rain);
  const snow = samples.some(({ code }) => snowCodes.has(code));
  const wind = samples.some((sample) => (sample.wind ?? 0) >= 23);
  const sun = samples.some((sample) => (sample.sunshine ?? 0) >= 650);
  const humid = samples.some((sample) => (sample.humidity ?? 0) >= 85);

  // The adjustment changes the clothing threshold, while both cards keep the forecast values.
  const perceived = worst.feelsLike - warmth;
  const thermalOutfit = perceived <= 6 ? outfits.winter : perceived <= 14 ? outfits.jacket : perceived <= 21 ? outfits.layers : outfits.summer;
  const outfit = rain.length ? (thermalOutfit === outfits.winter ? outfits.winterRain : outfits.rain) : thermalOutfit;
  const alerts: string[] = [];
  if (snow) alerts.push('눈길 주의');
  if (rain.length === 1) {
    const period = rain[0];
    alerts.push(period.endTime ? `${period.name}에 비` : `${period.name}길 비`);
  }
  if (colder) alerts.push('어제보다 쌀쌀해요');
  if (warmest - worst.feelsLike >= 8) alerts.push('시간대별 차이가 커요');
  if (wind) alerts.push('바람이 강해요');

  let backdrop: Backdrop = 'clear';
  let condition = worst.code <= 1 ? '맑음' : '흐림';
  if (snow) { backdrop = 'snow'; condition = rain.length ? '눈·비 예보' : '눈'; }
  else if (rain.length) { backdrop = 'rain'; condition = '비 예보'; }
  else if (wind) { backdrop = 'wind'; condition = '강한 바람'; }
  else if (sun) { backdrop = 'sunlight'; condition = '강한 햇빛'; }
  else if (humid) { backdrop = 'humidity'; condition = '높은 습도'; }
  else if (worst.code === 45 || worst.code === 48) { backdrop = 'humidity'; condition = '안개'; }
  else if (worst.code >= 2) backdrop = 'cloudy';

  return { outfit, periods, alerts: alerts.slice(0, 2), backdrop, condition };
}
