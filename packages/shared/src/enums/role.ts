import { z } from 'zod';

/** Staff roles (BRD §3). Set by Admin; a user has exactly one role. */
export const Role = {
  ADMIN: 'ADMIN',
  TA: 'TA',
  SECURITY: 'SECURITY',
  INTERVIEWER: 'INTERVIEWER',
} as const;

export type Role = (typeof Role)[keyof typeof Role];

export const roleSchema = z.enum(Role);
