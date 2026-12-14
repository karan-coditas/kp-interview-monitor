import { describe, expect, it } from 'vitest';
import { Role, roleSchema } from './role';
import { VisitStatus, visitStatusSchema } from './visit-status';

describe('enums', () => {
  it('exposes the four staff roles', () => {
    expect(Object.values(Role)).toEqual(['ADMIN', 'TA', 'SECURITY', 'INTERVIEWER']);
    expect(roleSchema.safeParse('GUEST').success).toBe(false);
  });

  it('exposes the nine visit states', () => {
    expect(Object.keys(VisitStatus)).toHaveLength(9);
    expect(visitStatusSchema.parse('OVERTIME')).toBe(VisitStatus.OVERTIME);
  });
});
