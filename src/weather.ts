import type { LocalArea } from './geolocation.ts';

export const TIME_ZONE = 'Asia/Seoul';

export const locations = {
  seoul: { name: '서울', latitude: 37.5665, longitude: 126.978 },
  mangwon: { name: '서울 망원동', latitude: 37.5560, longitude: 126.9044 },
  incheon: { name: '인천', latitude: 37.4563, longitude: 126.7052 },
  suwon: { name: '수원', latitude: 37.2636, longitude: 127.0286 },
  daejeon: { name: '대전', latitude: 36.3504, longitude: 127.3845 },
  daegu: { name: '대구', latitude: 35.8714, longitude: 128.6014 },
  gwangju: { name: '광주', latitude: 35.1595, longitude: 126.8526 },
  busan: { name: '부산', latitude: 35.1796, longitude: 129.0756 },
  jeju: { name: '제주', latitude: 33.4996, longitude: 126.5312 },
};

export type LocationId = keyof typeof locations;
export type ForecastPlace = LocationId | LocalArea;
export function placeKey(place: ForecastPlace): string {
  return typeof place === 'string' ? place : `${place.latitude},${place.longitude}`;
}

export interface ForecastHour {
  time: string;
  feelsLike: number;
  code: number;
  rainChance: number | null;
  wind: number | null;
  humidity: number | null;
  sunshine: number | null;
}

export interface Forecast {
  location: string;
  fetchedAt: string;
  hours: ForecastHour[];
  daylight?: { sunrise: string; sunset: string };
}

const forecastFields = [
  'apparent_temperature', 'weather_code', 'precipitation_probability',
  'wind_speed_10m', 'relative_humidity_2m', 'shortwave_radiation',
] as const;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const clockFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function dateKey(date: Date): string {
  const parts = dateFormatter.formatToParts(date);
  return ['year', 'month', 'day'].map((type) => parts.find((part) => part.type === type)!.value).join('-');
}

export function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T12:00:00+09:00`);
  date.setUTCDate(date.getUTCDate() + offset);
  return dateKey(date);
}

export function isNight(forecast: Forecast, now: Date): boolean {
  if (!forecast.daylight) return false;
  const localTime = `${dateKey(now)}T${clockFormatter.format(now)}`;
  return localTime < forecast.daylight.sunrise || localTime >= forecast.daylight.sunset;
}

export async function fetchForecast(location: ForecastPlace, signal?: AbortSignal): Promise<Forecast> {
  const place = typeof location === 'string' ? locations[location] : location;
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: String(place.latitude), longitude: String(place.longitude), timezone: TIME_ZONE,
    hourly: forecastFields.join(','), daily: 'sunrise,sunset', past_days: '1', forecast_days: '2',
  }).toString();

  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Forecast HTTP ${response.status}`);
  const { hourly, daily } = await response.json() as { hourly?: Record<string, unknown[]>; daily?: Record<string, unknown[]> };
  if (!Array.isArray(hourly?.time)) throw new Error('Missing forecast hours');

  const hours = hourly.time.flatMap((time, index): ForecastHour[] => {
    const feelsLike = finite(hourly.apparent_temperature?.[index]);
    const code = finite(hourly.weather_code?.[index]);
    if (typeof time !== 'string' || feelsLike === null || code === null) return [];
    return [{
      time, feelsLike, code,
      rainChance: finite(hourly.precipitation_probability?.[index]),
      wind: finite(hourly.wind_speed_10m?.[index]),
      humidity: finite(hourly.relative_humidity_2m?.[index]),
      sunshine: finite(hourly.shortwave_radiation?.[index]),
    }];
  });
  const day = dateKey(new Date());
  if (!hours.some((hour) => hour.time.startsWith(day))) {
    throw new Error('Missing current day forecast');
  }
  const index = daily?.time?.indexOf(day) ?? -1;
  const sunrise = daily?.sunrise?.[index];
  const sunset = daily?.sunset?.[index];
  const daylight = typeof sunrise === 'string' && typeof sunset === 'string' ? { sunrise, sunset } : undefined;
  return { location: placeKey(location), fetchedAt: new Date().toISOString(), hours, daylight };
}
