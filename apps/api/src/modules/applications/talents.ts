import { BigIntField } from '../../common/bigint-field';
import { Body, Controller, Get, HttpStatus, Injectable, Param, Post, Query, UseGuards } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { CompanyId } from '../../common/decorators/company-id';
import { CompanyApprovedGuard } from '../../common/guards/company-approved.guard';
import { TracerCompletedGuard } from '../../common/guards/tracer-completed.guard';
import { ParseBigIntPipe } from '../../common/ids';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { ApplicationsService } from './applications.service';

const toBigInt = ({ value }: { value: unknown }) => (value === undefined || value === '' ? undefined : BigInt(value as string));

class TalentQuery {
  @IsOptional() @Transform(toBigInt) studyProgramId?: bigint;
  @IsOptional() @Type(() => Number) @IsInt() graduationYearFrom?: number;
  @IsOptional() @Type(() => Number) @IsInt() graduationYearTo?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(4) minGpa?: number;
  @IsOptional() @Transform(({ value }) => (Array.isArray(value) ? value : String(value).split(',')).filter(Boolean).map((v: string) => BigInt(v))) @IsArray() skillIds?: bigint[];
  @IsOptional() @IsString() @MaxLength(100) certification?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @Transform(({ value }) => value === 'true') @IsBoolean() openToWork?: boolean;
}

class InviteDto {
  @BigIntField() jobPostingId: bigint;
  @IsOptional() @IsString() @MaxLength(2000) message?: string;
}

@Injectable()
export class TalentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly settings: SettingsService,
    private readonly alumniService: AlumniService,
    private readonly applications: ApplicationsService,
  ) {}

  /**
   * Hanya alumni yang memilih terlihat dan sudah menyelesaikan tracer.
   * Nomor HP hanya ikut bila kontak sudah terbuka untuk perusahaan ini (UU PDP): alumni pernah melamar
   * lowongan perusahaan ini (tidak ditarik) atau menerima undangannya. Selain itu phone = null.
   */
  async search(companyId: bigint, q: TalentQuery) {
    const where: Prisma.AlumniWhereInput = {
      deletedAt: null,
      talentVisible: true,
      user: { status: 'active' },
      tracerResponses: { some: { submittedAt: { not: null } } },
      studyProgramId: q.studyProgramId,
      graduationYear: { gte: q.graduationYearFrom, lte: q.graduationYearTo },
      gpa: q.minGpa !== undefined ? { gte: q.minGpa } : undefined,
      province: q.province ? { contains: q.province } : undefined,
      openToWork: q.openToWork || undefined,
      AND: [
        ...(q.skillIds ?? []).map((skillId) => ({ skills: { some: { skillId } } })),
        ...(q.certification ? [{ certifications: { some: { name: { contains: q.certification } } } }] : []),
      ],
    };
    const [rows, invited] = await Promise.all([
      this.prisma.alumni.findMany({
        where,
        select: {
          id: true,
          name: true,
          graduationYear: true,
          gpa: true,
          headline: true,
          province: true,
          city: true,
          openToWork: true,
          phone: true,
          studyProgram: { select: { name: true, level: true } },
          skills: { select: { skill: { select: { id: true, name: true } } } },
          certifications: { select: { name: true, issuer: true, category: true, role: true }, orderBy: [{ category: 'asc' }, { issuedAt: 'desc' }] },
          careerEntries: { where: { isCurrent: true, deletedAt: null }, select: { activityType: true, position: true, organizationName: true } },
        },
        orderBy: [{ openToWork: 'desc' }, { graduationYear: 'desc' }],
        take: 100,
      }),
      this.prisma.jobInvitation.findMany({ where: { jobPosting: { companyId } }, select: { alumniId: true, jobPostingId: true, status: true } }),
    ]);
    const applications = await this.prisma.jobApplication.findMany({
      where: { alumniId: { in: rows.map((r) => r.id) }, jobPosting: { companyId } },
      select: { alumniId: true, jobPostingId: true, status: true },
    });
    const applied = applications.filter((a) => a.status !== 'withdrawn');
    const unlocked = new Set([...applied.map((a) => a.alumniId), ...invited.filter((i) => i.status === 'accepted').map((i) => i.alumniId)].map(String));
    return rows.map(({ phone, ...r }) => {
      const contactUnlocked = unlocked.has(r.id.toString());
      return {
        ...r,
        phone: contactUnlocked ? phone : null,
        contactUnlocked,
        invitations: invited.filter((i) => i.alumniId === r.id),
        applications: applications.filter((a) => a.alumniId === r.id).map(({ jobPostingId, status }) => ({ jobPostingId, status })),
      };
    });
  }

  async invite(companyId: bigint, userId: bigint, alumniId: bigint, dto: InviteDto) {
    const limit = Number(await this.settings.get('talent.invites_per_day', 50));
    const today = await this.prisma.jobInvitation.count({ where: { jobPosting: { companyId }, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
    if (today >= limit) throw new AppException('RATE_LIMITED', `Batas ${limit} undangan per hari sudah tercapai.`, HttpStatus.TOO_MANY_REQUESTS);

    const job = await this.prisma.jobPosting.findFirst({ where: { id: dto.jobPostingId, companyId, status: 'published', deletedAt: null }, include: { company: true } });
    if (!job) throw new AppException('JOB_CLOSED', 'Pilih lowongan perusahaan Anda yang sedang tayang.', HttpStatus.UNPROCESSABLE_ENTITY);
    const alumni = await this.prisma.alumni.findFirst({ where: { id: alumniId, talentVisible: true, deletedAt: null } });
    if (!alumni) throw notFound('Talenta');
    // Lamaran yang ditarik alumni tidak menghalangi undangan: perusahaan tetap boleh mengajak melamar lagi.
    const application = await this.prisma.jobApplication.findUnique({ where: { jobPostingId_alumniId: { jobPostingId: job.id, alumniId } } });
    if (application && application.status !== 'withdrawn') {
      throw new AppException('ALREADY_APPLIED', 'Alumni ini sudah melamar lowongan tersebut.', HttpStatus.CONFLICT);
    }
    const previous = await this.prisma.jobInvitation.findUnique({ where: { jobPostingId_alumniId: { jobPostingId: job.id, alumniId } } });
    if (previous && previous.status === 'sent') throw new AppException('CONFLICT', 'Undangan untuk lowongan ini masih menunggu jawaban alumni.', HttpStatus.CONFLICT);
    if (previous && !application) throw new AppException('CONFLICT', 'Alumni ini sudah pernah diundang ke lowongan tersebut.', HttpStatus.CONFLICT);
    // Undangan lama (satu per lowongan) dipakai ulang setelah alumni menarik lamarannya.
    const data = { invitedById: userId, message: dto.message ?? null, status: 'sent' as const, respondedAt: null, createdAt: new Date() };
    const invitation = previous
      ? await this.prisma.jobInvitation.update({ where: { id: previous.id }, data })
      : await this.prisma.jobInvitation.create({ data: { jobPostingId: job.id, alumniId, invitedById: userId, message: dto.message } });
    if (alumni.userId) {
      await this.notifications.notify([alumni.userId], {
        type: 'invitation.new',
        title: `${job.company.name} mengundang Anda melamar`,
        body: job.title,
        data: { url: '/undangan' },
        channels: ['email'],
      });
    }
    return invitation;
  }

  async forAlumni(userId: bigint) {
    const a = await this.alumniService.forUser(userId);
    return this.prisma.jobInvitation.findMany({
      where: { alumniId: a.id },
      include: { jobPosting: { select: { id: true, title: true, city: true, workMode: true, deadline: true, status: true, company: { select: { name: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async respond(userId: bigint, invitationId: bigint, accept: boolean) {
    const a = await this.alumniService.forUser(userId);
    const inv = await this.prisma.jobInvitation.findUnique({ where: { id: invitationId }, include: { jobPosting: { include: { company: true } } } });
    if (!inv || inv.alumniId !== a.id) throw forbidden();
    if (inv.status !== 'sent') throw new AppException('INVALID_STATUS_TRANSITION', 'Undangan ini sudah dijawab atau kedaluwarsa.', HttpStatus.CONFLICT);
    if (!accept) {
      await this.prisma.jobInvitation.update({ where: { id: inv.id }, data: { status: 'declined', respondedAt: new Date() } });
      return { status: 'declined' };
    }
    // Menerima = lamaran `applied` + percakapan terbuka.
    const application = await this.applications.apply(userId, inv.jobPostingId, undefined, inv.id);
    await this.prisma.jobInvitation.update({ where: { id: inv.id }, data: { status: 'accepted', respondedAt: new Date() } });
    return { status: 'accepted', applicationId: application.id };
  }
}

@Controller('employer/talents')
@Roles('employer')
@UseGuards(CompanyApprovedGuard)
export class EmployerTalentsController {
  constructor(private readonly talents: TalentsService) {}

  @Get()
  search(@CompanyId() companyId: bigint, @Query() q: TalentQuery) {
    return this.talents.search(companyId, q);
  }

  @Post(':alumniId/invite')
  invite(@CompanyId() companyId: bigint, @CurrentUser() user: AuthUser, @Param('alumniId', ParseBigIntPipe) id: bigint, @Body() dto: InviteDto) {
    return this.talents.invite(companyId, user.id, id, dto);
  }
}

@Controller('alumni/invitations')
@Roles('alumni')
@UseGuards(TracerCompletedGuard)
export class AlumniInvitationsController {
  constructor(private readonly talents: TalentsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.talents.forAlumni(user.id);
  }

  @Post(':id/accept')
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.talents.respond(user.id, id, true);
  }

  @Post(':id/decline')
  decline(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.talents.respond(user.id, id, false);
  }
}
