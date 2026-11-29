import type { CooperationStatus } from '@prisma/client';

export type CooperationActor = 'admin' | 'employer';

/** Masih bisa berubah; accepted/rejected/cancelled final. */
export const OPEN_COOPERATION_STATUSES: readonly CooperationStatus[] = ['submitted', 'in_review'];

// Admin: submitted -> in_review -> accepted | rejected (boleh langsung memutuskan tanpa in_review).
// Perusahaan: hanya membatalkan selama belum final.
const TRANSITIONS: Record<CooperationActor, Partial<Record<CooperationStatus, readonly CooperationStatus[]>>> = {
  admin: {
    submitted: ['in_review', 'accepted', 'rejected'],
    in_review: ['accepted', 'rejected'],
  },
  employer: {
    submitted: ['cancelled'],
    in_review: ['cancelled'],
  },
};

export function canTransitionCooperation(from: CooperationStatus, to: CooperationStatus, actor: CooperationActor) {
  return TRANSITIONS[actor][from]?.includes(to) ?? false;
}
