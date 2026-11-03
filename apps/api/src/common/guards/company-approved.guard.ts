import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AppException } from '../app-exception';

// Menaruh req.companyId agar controller employer tidak query ulang keanggotaan.
@Injectable()
export class CompanyApprovedGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const member = await this.prisma.companyUser.findUnique({
      where: { userId: req.user.id },
      include: { company: { select: { id: true, status: true, deletedAt: true } } },
    });
    if (!member || member.company.deletedAt || member.company.status !== 'approved') {
      throw new AppException(
        'COMPANY_NOT_APPROVED',
        'Perusahaan Anda belum disetujui. Lowongan dan pencarian talenta terbuka setelah verifikasi.',
        HttpStatus.FORBIDDEN,
        { company_status: member?.company.status ?? null },
      );
    }
    req.companyId = member.company.id;
    return true;
  }
}
