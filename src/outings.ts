import type { Trip } from './recommendation.ts';

export const outingBlocks = {
  dawn: { name: '아침', time: '06:00', endTime: '09:00' },
  morning: { name: '오전', time: '09:00', endTime: '12:00' },
  noon: { name: '점심', time: '12:00', endTime: '14:00' },
  afternoon: { name: '오후', time: '14:00', endTime: '18:00' },
  evening: { name: '저녁', time: '18:00', endTime: '22:00' },
  night: { name: '밤', time: '22:00', endTime: '06:00' },
} as const;

export type BlockId = keyof typeof outingBlocks;
export const blockIds = Object.keys(outingBlocks) as BlockId[];

export interface OutingSchedule {
  departure: string;
  returnTime: string;
  outingBlocks?: BlockId[];
}

export function selectedTrips(schedule: OutingSchedule): Trip[] {
  if (schedule.outingBlocks?.length) {
    return blockIds.filter((id) => schedule.outingBlocks?.includes(id)).map((id) => outingBlocks[id]);
  }
  return [
    { name: '출근', time: schedule.departure },
    { name: '퇴근', time: schedule.returnTime },
  ];
}
