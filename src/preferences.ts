import { locations, shiftDay } from './weather.ts';
import type { LocationId } from './weather.ts';
import type { Feedback } from './recommendation.ts';

export interface Preferences {
  location: LocationId;
  departure: string;
  returnTime: string;
  warmth: number;
  seenDays: string[];
  promptedDay?: string;
  feedback?: { day: string; answer: Feedback; before: number; after: number };
}

export const defaults: Preferences = {
  location: 'seoul', departure: '08:00', returnTime: '18:00', warmth: 0, seenDays: [],
};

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
  return { ...defaults, ...stored };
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
