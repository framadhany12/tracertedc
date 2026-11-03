import { Body, Controller, Get, HttpCode, HttpStatus, Injectable, Module, Post } from '@nestjs/common';
import * as argon2 from 'argon2';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { AppException } from '../../common/app-exception';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';
import { StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';
import { AuditService } from '../audit/audit.service';

class DeleteDto {
  @IsString() @MinLength(1) @MaxLength(200) password: string;
  @IsString() @MinLength(5) @MaxLength(50) confirmation: string;
}

@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly alumni: AlumniService,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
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

  /**
   * Hapus akun = anonimisasi. Identitas dihapus, jawaban tracer & riwayat karier tetap untuk statistik agregat.
   */
  async deleteAccount(userId: bigint, password: string, confirmation: string, meta: RequestMeta) {
    if (confirmation.trim().toUpperCase() !== 'HAPUS AKUN') {
      throw new AppException('VALIDATION_FAILED', 'Ketik HAPUS AKUN untuk mengonfirmasi.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.password || !(await argon2.verify(user.password, password))) {
      throw new AppException('INVALID_CREDENTIALS', 'Kata sandi salah.', HttpStatus.UNAUTHORIZED);
    }
    const a = await this.alumni.forUser(userId);
    const docs = await this.prisma.alumniDocument.findMany({ where: { alumniId: a.id } });
    const label = `Alumni anonim ${a.id}`;
    await this.prisma.$transaction([
      this.prisma.alumni.update({
        where: { id: a.id },
        data: { name: label, nim: `ANON-${a.id}`, email: null, phone: null, headline: null, summary: null, city: null, openToWork: false, talentVisible: false, contactMissing: true, userId: null, deletedAt: new Date() },
      }),
      this.prisma.alumniDocument.updateMany({ where: { alumniId: a.id }, data: { deletedAt: new Date(), title: 'dihapus' } }),
      this.prisma.alumniCertification.deleteMany({ where: { alumniId: a.id } }),
      this.prisma.alumniSkill.deleteMany({ where: { alumniId: a.id } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
      this.prisma.user.update({
        where: { id: userId },
        data: { name: label, username: null, email: null, phone: null, password: null, twoFactorSecret: null, status: 'suspended', deletedAt: new Date() },
      }),
    ]);
    // File CV dihapus fisik; lamaran lama hanya menyimpan referensi dokumen yang sudah ditandai terhapus.
    await Promise.all(docs.map((d) => this.storage.remove(d.filePath)));
    ActiveAccountGuard.invalidate(userId);
    await this.audit.log({ userId: null, action: 'alumni.anonymize', subjectType: 'alumni', subjectId: a.id, meta });
    return { message: 'Akun dihapus. Data identitas Anda sudah dihapus dari sistem.' };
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

  @Post('delete-account')
  @HttpCode(200)
  remove(@CurrentUser() user: AuthUser, @Body() dto: DeleteDto, @ReqMeta() meta: RequestMeta) {
    return this.privacy.deleteAccount(user.id, dto.password, dto.confirmation, meta);
  }
}

@Module({ controllers: [PrivacyController], providers: [PrivacyService] })
export class PrivacyModule {}
