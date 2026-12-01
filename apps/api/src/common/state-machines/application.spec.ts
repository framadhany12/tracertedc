import { canTransition } from './application';

describe('application state machine', () => {
  it('allows forward jumps by employer', () => {
    expect(canTransition('applied', 'interview', 'employer')).toBe(true);
    expect(canTransition('reviewed', 'hired', 'employer')).toBe(true);
  });

  it('rejects backward moves', () => {
    expect(canTransition('interview', 'reviewed', 'employer')).toBe(false);
    expect(canTransition('reviewed', 'applied', 'employer')).toBe(false);
  });

  it('locks final statuses', () => {
    for (const to of ['applied', 'reviewed', 'interview', 'hired', 'rejected', 'withdrawn'] as const) {
      expect(canTransition('hired', to, 'employer')).toBe(false);
      expect(canTransition('rejected', to, 'alumni')).toBe(false);
      expect(canTransition('withdrawn', to, 'employer')).toBe(false);
    }
  });

  it('reserves withdrawn for alumni', () => {
    expect(canTransition('reviewed', 'withdrawn', 'alumni')).toBe(true);
    // Sudah dijadwalkan wawancara: tidak bisa ditarik.
    expect(canTransition('interview', 'withdrawn', 'alumni')).toBe(false);
    expect(canTransition('interview', 'withdrawn', 'employer')).toBe(false);
    expect(canTransition('applied', 'reviewed', 'alumni')).toBe(false);
  });
});
