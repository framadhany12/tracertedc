import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { isUniversityScope } from '../admin-scope';
import { forbidden } from '../app-exception';

/** Hanya super admin / admin bercakupan universitas. Admin jurusan/prodi ditolak. */
@Injectable()
export class UniversityScopeGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    if (!(await isUniversityScope(this.prisma, req.user))) throw forbidden('Data, akun, dan impor alumni dikelola admin tingkat universitas.');
    return true;
  }
}
