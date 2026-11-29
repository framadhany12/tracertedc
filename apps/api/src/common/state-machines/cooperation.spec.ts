import { canTransitionCooperation } from './cooperation';

describe('cooperation request state machine', () => {
  it('lets admin review then decide, or decide directly', () => {
    expect(canTransitionCooperation('submitted', 'in_review', 'admin')).toBe(true);
    expect(canTransitionCooperation('in_review', 'accepted', 'admin')).toBe(true);
    expect(canTransitionCooperation('in_review', 'rejected', 'admin')).toBe(true);
    expect(canTransitionCooperation('submitted', 'accepted', 'admin')).toBe(true);
  });

  it('never moves backward', () => {
    expect(canTransitionCooperation('in_review', 'submitted', 'admin')).toBe(false);
    expect(canTransitionCooperation('in_review', 'in_review', 'admin')).toBe(false);
  });

  it('locks final statuses for everyone', () => {
    for (const from of ['accepted', 'rejected', 'cancelled'] as const) {
      for (const to of ['submitted', 'in_review', 'accepted', 'rejected', 'cancelled'] as const) {
        expect(canTransitionCooperation(from, to, 'admin')).toBe(false);
        expect(canTransitionCooperation(from, to, 'employer')).toBe(false);
      }
    }
  });

  it('reserves cancel for the employer and decisions for admin', () => {
    expect(canTransitionCooperation('submitted', 'cancelled', 'employer')).toBe(true);
    expect(canTransitionCooperation('in_review', 'cancelled', 'employer')).toBe(true);
    expect(canTransitionCooperation('submitted', 'cancelled', 'admin')).toBe(false);
    expect(canTransitionCooperation('submitted', 'accepted', 'employer')).toBe(false);
  });
});
