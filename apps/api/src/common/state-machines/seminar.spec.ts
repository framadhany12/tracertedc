import { canTransitionSeminar, registrationClosesAt, restoreTarget, seminarPhase } from './seminar';

describe('company-proposed seminar', () => {
  it('needs admin approval before it goes live', () => {
    expect(canTransitionSeminar('draft', 'pending', 'company')).toBe(true);
    expect(canTransitionSeminar('draft', 'published', 'company')).toBe(false);
    expect(canTransitionSeminar('pending', 'published', 'company')).toBe(false);
    expect(canTransitionSeminar('pending', 'published', 'admin')).toBe(true);
    expect(canTransitionSeminar('pending', 'rejected', 'admin')).toBe(true);
  });

  it('lets the company withdraw or resubmit, but not touch a published seminar', () => {
    expect(canTransitionSeminar('pending', 'draft', 'company')).toBe(true);
    expect(canTransitionSeminar('rejected', 'pending', 'company')).toBe(true);
    expect(canTransitionSeminar('published', 'cancelled', 'company')).toBe(false);
  });

  it('keeps rejected proposals with the company until resubmitted', () => {
    expect(canTransitionSeminar('rejected', 'published', 'admin')).toBe(false);
  });
});

describe('restoring a cancelled seminar', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const future = new Date('2026-12-10T09:00:00Z');
  const past = new Date('2026-11-20T09:00:00Z');
  const ok = { hasRegistrations: false, publishable: true };
  const cancelled = (over: Partial<{ statusBeforeCancel: 'draft' | 'published' | null; companyId: bigint | null; startsAt: Date }>) => ({
    status: 'cancelled' as const,
    statusBeforeCancel: 'published' as const,
    companyId: null,
    startsAt: future,
    ...over,
  });

  it('puts a previously live seminar back on air when it is still ahead', () => {
    expect(restoreTarget(cancelled({ companyId: 5n }), ok, now)).toBe('published');
    expect(restoreTarget(cancelled({}), ok, now)).toBe('published');
  });

  it('sends company proposals back for review when the date has passed or data is incomplete', () => {
    expect(restoreTarget(cancelled({ companyId: 5n, startsAt: past }), ok, now)).toBe('pending');
    expect(restoreTarget(cancelled({ companyId: 5n }), { ...ok, publishable: false }, now)).toBe('pending');
  });

  it('returns campus seminars to draft when they cannot go live directly', () => {
    expect(restoreTarget(cancelled({ startsAt: past }), ok, now)).toBe('draft');
    expect(restoreTarget(cancelled({ statusBeforeCancel: 'draft' }), ok, now)).toBe('draft');
  });

  it('infers the old status for rows cancelled before it was recorded', () => {
    expect(restoreTarget(cancelled({ statusBeforeCancel: null }), ok, now)).toBe('draft');
    expect(restoreTarget(cancelled({ statusBeforeCancel: null }), { ...ok, hasRegistrations: true }, now)).toBe('published');
    expect(restoreTarget(cancelled({ statusBeforeCancel: null, companyId: 5n }), ok, now)).toBe('published');
  });

  it('only applies to cancelled seminars', () => {
    expect(restoreTarget({ status: 'published', statusBeforeCancel: null, companyId: null, startsAt: future }, ok, now)).toBeNull();
  });
});

describe('seminar phase', () => {
  const startsAt = new Date('2026-12-10T09:00:00Z');
  const at = (iso: string) => new Date(iso);

  it('follows the schedule for published seminars', () => {
    const s = { status: 'published' as const, startsAt, endsAt: new Date('2026-12-10T12:00:00Z') };
    expect(seminarPhase(s, at('2026-12-10T08:59:00Z'))).toBe('upcoming');
    expect(seminarPhase(s, at('2026-12-10T10:00:00Z'))).toBe('ongoing');
    expect(seminarPhase(s, at('2026-12-10T12:00:00Z'))).toBe('completed');
  });

  it('assumes three hours when no end time is set', () => {
    const s = { status: 'published' as const, startsAt, endsAt: null };
    expect(seminarPhase(s, at('2026-12-10T11:59:00Z'))).toBe('ongoing');
    expect(seminarPhase(s, at('2026-12-10T12:00:00Z'))).toBe('completed');
  });

  it('never marks drafts or cancelled seminars as held', () => {
    const later = at('2027-01-01T00:00:00Z');
    expect(seminarPhase({ status: 'cancelled', startsAt, endsAt: null }, later)).toBe('cancelled');
    expect(seminarPhase({ status: 'draft', startsAt, endsAt: null }, later)).toBe('draft');
  });
});

describe('seminar state machine', () => {
  it('publishes or cancels a draft', () => {
    expect(canTransitionSeminar('draft', 'published')).toBe(true);
    expect(canTransitionSeminar('draft', 'cancelled')).toBe(true);
  });

  it('never returns a published seminar to draft', () => {
    expect(canTransitionSeminar('published', 'draft')).toBe(false);
    expect(canTransitionSeminar('published', 'cancelled')).toBe(true);
  });

  it('locks cancelled seminars', () => {
    for (const to of ['draft', 'published', 'cancelled'] as const) expect(canTransitionSeminar('cancelled', to)).toBe(false);
  });

  it('closes registration at the deadline, or at start when none is set', () => {
    const startsAt = new Date('2026-12-10T09:00:00Z');
    const deadline = new Date('2026-12-08T17:00:00Z');
    expect(registrationClosesAt({ startsAt, registrationDeadline: deadline })).toBe(deadline);
    expect(registrationClosesAt({ startsAt, registrationDeadline: null })).toBe(startsAt);
  });
});
