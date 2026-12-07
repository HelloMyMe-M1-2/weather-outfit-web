import type { OutingSchedule } from './outings.ts';
import type { recommend } from './recommendation.ts';
import type { LocationId } from './weather.ts';

export const notificationTimes = Array.from({ length: 10 }, (_, i) =>
  `${String(6 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
export const defaultNotificationTime = '07:30';

export interface PushSettings {
  location: LocationId;
  time: string;
}

export interface PushProfile {
  daily: OutingSchedule;
  today?: { day: string; value: OutingSchedule };
  warmth: number;
  feedback?: { day: string; before: number; after: number };
}

type Recommendation = NonNullable<ReturnType<typeof recommend>>;
export type OutfitDisplay = Pick<Recommendation, 'outfit' | 'backdrop' | 'condition'>;
export interface PushNotice extends OutfitDisplay {
  day: string;
  location: LocationId;
  alerts: string[];
  night: boolean;
  periods: { name: string; time: string; endTime?: string; feelsLike: number | null; rain: boolean }[];
}
