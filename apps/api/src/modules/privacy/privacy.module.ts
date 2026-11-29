import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';

/**
 * Privasi data alumni: unduh salinan data pribadi (hak akses UU PDP).
 * Fitur hapus akun mandiri sengaja tidak disediakan; penghapusan data alumni dilakukan admin kampus.
 */
@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alumni: AlumniService,
  ) {}

  /** Salinan data pribadi milik alumni (hak akses UU PDP). */
  async export(userId: bigint) {
    const a = await this.alumni.forUser(userId);
    const [user, alumni] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { name: true, username: true, email: true, phone: true, createdAt: true, lastLoginAt: true, consents: { select: { type: true, textVersion: true, agreedAt: true } } },
      }),
      this.prisma.alumni.findUniqueOrThrow({
        where: { id: a.id },
        include: {
          studyProgram: { select: { name: true, level: true, pddiktiCode: true } },
          skills: { select: { skill: { select: { name: true } }, level: true } },
          certifications: true,
          documents: { where: { deletedAt: null }, select: { type: true, title: true, createdAt: true } },
          careerEntries: { where: { deletedAt: null }, include: { salaryRange: { select: { label: true } } } },
          tracerResponses: { include: { tracerPeriod: { select: { name: true } }, answers: { include: { question: { select: { text: true, code: true } } } } } },
          applications: { include: { jobPosting: { select: { title: true, company: { select: { name: true } } } }, histories: true } },
        },
      }),
    ]);
    return { exportedAt: new Date(), account: user, alumni };
  }
}

@Controller('alumni/privacy')
@Roles('alumni')
export class PrivacyController {
  constructor(private readonly privacy: PrivacyService) {}

  @Get('export')
  export(@CurrentUser() user: AuthUser) {
    return this.privacy.export(user.id);
  }
}

@Module({ controllers: [PrivacyController], providers: [PrivacyService] })
export class PrivacyModule {}
