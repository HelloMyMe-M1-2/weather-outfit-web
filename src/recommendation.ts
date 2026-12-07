import { shiftDay } from './weather.ts';
import type { ForecastHour } from './weather.ts';

export type Feedback = 'cold' | 'fine' | 'hot';
export type Backdrop = 'clear' | 'wind' | 'sunlight' | 'rain' | 'humidity' | 'snow' | 'cloudy';

const outfits = {
  winter: { asset: 'wind', headline: '패딩에 목도리까지', clothing: ['패딩', '목도리'] },
  rain: { asset: 'rain', headline: '방수 겉옷에 우산까지', clothing: ['방수 겉옷', '긴팔', '우산'] },
  jacket: { asset: 'default', headline: '긴팔에 재킷 하나', clothing: ['가벼운 재킷', '긴팔'] },
  layers: { asset: 'humidity', headline: '얇은 옷을 한 겹 더', clothing: ['얇은 겉옷', '긴팔'] },
  summer: { asset: 'sunlight', headline: '반팔로 가볍게', clothing: ['반팔', '선글라스'] },
} as const;

export interface Trip {
  name: string;
  time: string;
}

export interface TripWeather extends Trip {
  forecast: ForecastHour | null;
  rainChance: number | null;
}

function tripWeather(hours: ForecastHour[], day: string, trip: Trip): TripWeather {
  const start = trip.time.slice(0, 2);
  const end = start === '23' ? `${shiftDay(day, 1)}T00:00` : `${day}T${String(Number(start) + 1).padStart(2, '0')}:00`;
  const forecast = hours.find((sample) => sample.time === `${day}T${start}:00`) ?? null;
  // Hourly precipitation probability describes the hour ending at the listed time.
  const rainChance = hours.find((sample) => sample.time === end)?.rainChance ?? null;
  return { ...trip, forecast, rainChance };
}

const snowCodes = new Set([71, 73, 75, 77, 85, 86]);
const rainCodes = new Set([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99]);

function isRain(hour: ForecastHour, rainChance: number | null): boolean {
  return rainCodes.has(hour.code) || (!snowCodes.has(hour.code) && (rainChance ?? 0) >= 55);
}

export function recommend(hours: ForecastHour[], day: string, trips: Trip[], warmth: number) {
  const periods = trips.map((trip) => tripWeather(hours, day, trip));
  const samples = periods.flatMap(({ forecast }) => forecast ? [forecast] : []);
  if (!samples.length) return null;

  const worst = samples.reduce((coldest, sample) => sample.feelsLike < coldest.feelsLike ? sample : coldest);
  const warmest = Math.max(...samples.map((sample) => sample.feelsLike));
  const yesterdayKey = shiftDay(day, -1);
  const comparable = trips.map((trip) => tripWeather(hours, yesterdayKey, trip).forecast);
  const yesterday = comparable.every((hour) => hour !== null)
    ? Math.min(...comparable.map((hour) => hour!.feelsLike))
    : null;
  const colder = yesterday !== null && samples.length === periods.length && yesterday - worst.feelsLike >= 4;
  const rain = periods.filter(({ forecast, rainChance }) => forecast && isRain(forecast, rainChance));
  const snow = samples.some(({ code }) => snowCodes.has(code));
  const wind = samples.some((sample) => (sample.wind ?? 0) >= 23);
  const sun = samples.some((sample) => (sample.sunshine ?? 0) >= 650);
  const humid = samples.some((sample) => (sample.humidity ?? 0) >= 85);

  // The adjustment changes the clothing threshold, while both cards keep the forecast values.
  const perceived = worst.feelsLike - warmth;
  const outfit = perceived <= 6 ? outfits.winter : rain.length ? outfits.rain : perceived <= 14
    ? outfits.jacket : perceived <= 21 ? outfits.layers : outfits.summer;
  const alerts: string[] = [];
  if (snow) alerts.push('눈길 주의');
  if (rain.length) alerts.push(rain.length === 1 ? `${rain[0].name}길 우산` : '외출할 때 우산');
  if (colder) alerts.push('어제보다 쌀쌀해요');
  if (warmest - worst.feelsLike >= 8) alerts.push('시간대별 차이가 커요');
  if (wind) alerts.push('바람이 강해요');

  let backdrop: Backdrop = 'clear';
  let condition = worst.code <= 1 ? '맑음' : '흐림';
  if (snow) { backdrop = 'snow'; condition = '눈'; }
  else if (rain.length) { backdrop = 'rain'; condition = '비 예보'; }
  else if (wind) { backdrop = 'wind'; condition = '강한 바람'; }
  else if (sun) { backdrop = 'sunlight'; condition = '강한 햇빛'; }
  else if (humid) { backdrop = 'humidity'; condition = '높은 습도'; }
  else if (worst.code === 45 || worst.code === 48) { backdrop = 'humidity'; condition = '안개'; }
  else if (worst.code >= 2) backdrop = 'cloudy';

  return { outfit, periods, alerts: alerts.slice(0, 2), backdrop, condition };
}
