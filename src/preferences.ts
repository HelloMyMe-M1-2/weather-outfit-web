import { locations, shiftDay } from './weather.ts';
import type { LocationId } from './weather.ts';
import type { Feedback } from './recommendation.ts';
import type { OutingSchedule } from './outings.ts';

export interface Preferences extends OutingSchedule {
  location: LocationId;
  locationMode: 'auto' | 'manual';
  warmth: number;
  motion: boolean;
  calibrated: boolean;
  todaySchedule?: { day: string; value: OutingSchedule };
  seenDays: string[];
  promptedDay?: string;
  feedback?: { day: string; answer: Feedback; before: number; after: number };
}

export const defaults: Preferences = {
  location: 'seoul', locationMode: 'auto', departure: '08:00', returnTime: '18:00', warmth: 0, motion: true, calibrated: false, seenDays: [],
};

export function activeSchedule(settings: Preferences, day: string): OutingSchedule {
  if (settings.todaySchedule?.day === day) return settings.todaySchedule.value;
  const { departure, returnTime, outingBlocks } = settings;
  return { departure, returnTime, outingBlocks };
}

export function warmthDescription(warmth: number, compact = false): string {
  if (!warmth) return compact ? '보통' : '추위와 더위에 보통인 편';
  const temperature = warmth > 0 ? '추위' : '더위';
  const degree = Math.abs(warmth) >= 3 ? '많이' : '조금 더';
  return compact ? `${temperature}를 ${degree} 타요` : `보통보다 ${temperature}를 ${degree} 타는 편`;
}

export function loadStored<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') as T; }
  catch { return null; }
}

export function storeLocal(key: string, data: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(data)); }
  catch { /* The current browser session still works. */ }
}

export const preferencesKey = 'hmm:preferences:v1';

export function readPreferences(): Preferences {
  const stored = loadStored<Preferences>(preferencesKey);
  if (!stored || !Object.hasOwn(locations, stored.location)) return defaults;
  // Preserve previously picked regions when upgrading a stored preference.
  return { ...defaults, ...stored, locationMode: stored.locationMode ?? (stored.location === 'seoul' ? 'auto' : 'manual') };
}

export function setDaySeen(settings: Preferences, day: string): Preferences {
  if (settings.seenDays.includes(day)) return settings;
  return { ...settings, seenDays: [day, ...settings.seenDays].slice(0, 2) };
}

export function canGiveFeedback(settings: Preferences, day: string): boolean {
  return settings.feedback?.day !== day && settings.seenDays.includes(shiftDay(day, -1));
}

export function currentWarmth(settings: Preferences, day: string): number {
  const feedback = settings.feedback;
  const adjustment = feedback ? (feedback.day < day ? feedback.after : feedback.before) : 0;
  return settings.warmth + adjustment;
}

export function recordFeedback(settings: Preferences, day: string, answer: Feedback): Preferences {
  if (!canGiveFeedback(settings, day)) return settings;
  const before = currentWarmth(settings, day) - settings.warmth;
  const change = { cold: 1, fine: 0, hot: -1 }[answer];
  const after = Math.max(-3, Math.min(3, before + change));
  return { ...settings, feedback: { day, answer, before, after } };
}
