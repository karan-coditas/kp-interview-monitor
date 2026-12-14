import { z } from 'zod';

/** Interview slot lifecycle states (BRD §8). */
export const SlotStatus = {
  SCHEDULED: 'SCHEDULED',
  IN_INTERVIEW: 'IN_INTERVIEW',
  OVERTIME: 'OVERTIME',
  COMPLETED: 'COMPLETED',
  CANCELLED: 'CANCELLED',
} as const;

export type SlotStatus = (typeof SlotStatus)[keyof typeof SlotStatus];

export const slotStatusSchema = z.enum(
  Object.values(SlotStatus) as [string, ...string[]],
);
