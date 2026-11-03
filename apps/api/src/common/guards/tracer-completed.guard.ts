import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { TracerService } from '../../modules/tracer/tracer.service';
import { AppException } from '../app-exception';

@Injectable()
export class TracerCompletedGuard implements CanActivate {
  constructor(private readonly tracer: TracerService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const { user } = ctx.switchToHttp().getRequest();
    const gate = await this.tracer.portalGate(user.id);
    if (gate.open) return true;
    throw new AppException(
      'TRACER_NOT_COMPLETED',
      'Selesaikan kuesioner tracer study untuk membuka job portal.',
      HttpStatus.FORBIDDEN,
      { tracer_period_id: gate.periodId?.toString() },
    );
  }
}
