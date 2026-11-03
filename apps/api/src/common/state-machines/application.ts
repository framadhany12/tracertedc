import { HttpStatus } from '@nestjs/common';
import { APPLICATION_TRANSITIONS, ApplicationStatus, FINAL_APPLICATION_STATUSES } from '@tracer/shared';
import { AppException } from '../app-exception';

export type ApplicationActor = 'employer' | 'alumni';

export function canTransition(from: ApplicationStatus, to: ApplicationStatus, actor: ApplicationActor): boolean {
  if (!APPLICATION_TRANSITIONS[from].includes(to)) return false;
  // withdrawn hanya milik alumni; alumni tidak boleh memindahkan ke status lain.
  if (to === 'withdrawn') return actor === 'alumni';
  return actor === 'employer';
}

export function assertTransition(from: ApplicationStatus, to: ApplicationStatus, actor: ApplicationActor) {
  if (canTransition(from, to, actor)) return;
  const reason = FINAL_APPLICATION_STATUSES.includes(from)
    ? `Lamaran sudah berstatus final (${from}) dan tidak bisa diubah.`
    : `Status tidak bisa berpindah dari ${from} ke ${to}.`;
  throw new AppException('INVALID_STATUS_TRANSITION', reason, HttpStatus.UNPROCESSABLE_ENTITY, { from, to });
}
