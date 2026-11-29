import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { TracerService } from '../../modules/tracer/tracer.service';
import { AppException } from '../app-exception';

/**
 * Gerbang portal alumni: lowongan, undangan perusahaan, lamaran, dan seminar baru terbuka setelah
 * (1) profil lengkap dan (2) kuesioner tracer wajib terkirim. Dicek di API, bukan hanya disembunyikan di UI.
 */
@Injectable()
export class TracerCompletedGuard implements CanActivate {
  constructor(private readonly tracer: TracerService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const { user } = ctx.switchToHttp().getRequest();
    const gate = await this.tracer.accessGate(user.id);
    if (gate.open) return true;
    const meta = { profile_missing: gate.profile.missing, tracer_completed: gate.tracer.completed, tracer_period_id: gate.tracer.periodId };
    if (!gate.tracer.completed) {
      throw new AppException('TRACER_NOT_COMPLETED', 'Selesaikan kuesioner tracer study dan lengkapi profil untuk membuka menu ini.', HttpStatus.FORBIDDEN, meta);
    }
    throw new AppException('PROFILE_INCOMPLETE', `Lengkapi profil Anda dulu: ${gate.profile.missing.join(', ')}.`, HttpStatus.FORBIDDEN, meta);
  }
}
