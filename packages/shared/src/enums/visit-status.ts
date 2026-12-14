import { z } from 'zod';

/**
 * Visit lifecycle states (BRD §5). Transitions are owned by module 03
 * (visit lifecycle and audit trail); this is only the vocabulary.
 */
export const VisitStatus = {
  SCHEDULED: 'SCHEDULED',
  ARRIVED: 'ARRIVED',
  CHECKED_IN: 'CHECKED_IN',
  IN_INTERVIEW: 'IN_INTERVIEW',
  OVERTIME: 'OVERTIME',
  CHECKED_OUT: 'CHECKED_OUT',
  DENIED: 'DENIED',
  NO_SHOW: 'NO_SHOW',
  CANCELLED: 'CANCELLED',
} as const;

export type VisitStatus = (typeof VisitStatus)[keyof typeof VisitStatus];

export const visitStatusSchema = z.enum(VisitStatus);
