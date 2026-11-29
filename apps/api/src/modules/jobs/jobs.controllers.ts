import { BadRequestException, Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { EmploymentType, WorkMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsDefined,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser, Public, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { CompanyId } from '../../common/decorators/company-id';
import { CompanyApprovedGuard } from '../../common/guards/company-approved.guard';
import { TracerCompletedGuard } from '../../common/guards/tracer-completed.guard';
import { ParseBigIntPipe } from '../../common/ids';
import { NewSkillDto } from '../../common/skills';
import { JobsService } from './jobs.service';

const toBigInt = ({ value }: { value: unknown }) =>
  value === null || value === '' || value === undefined ? null : BigInt(value as string);
const toBigIntArray = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => BigInt(v)) : value;

export class JobDto {
  @IsString() @MinLength(3) @MaxLength(200) title: string;
  @IsString() @MinLength(20, { message: 'Deskripsi minimal 20 karakter.' }) @MaxLength(20000) description: string;
  @IsOptional() @IsString() @MaxLength(20000) requirements?: string;
  @IsEnum(EmploymentType) employmentType: EmploymentType;
  @IsOptional() @IsEnum(WorkMode) workMode?: WorkMode;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @Transform(toBigInt) salaryMin?: bigint | null;
  @IsOptional() @Transform(toBigInt) salaryMax?: bigint | null;
  @IsOptional() @IsBoolean() showSalary?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(4) minGpa?: number | null;
  @IsOptional() @IsBoolean() allStudyPrograms?: boolean;
  @IsOptional() @IsArray() @Transform(toBigIntArray) studyProgramIds?: bigint[];
  @IsOptional() @IsArray() @Transform(toBigIntArray) skillIds?: bigint[];
  @IsOptional() @IsInt() @Min(1) quota?: number | null;
  @Type(() => Date) @IsDate() deadline: Date;
}

class UpdateJobDto extends PartialType(JobDto) {}

class AdminJobDto extends JobDto {
  @Transform(({ value }) => (typeof value === 'string' && /^\d+$/.test(value) ? BigInt(value) : value))
  @IsDefined({ message: 'Pilih perusahaan.' })
  companyId: bigint;
}

class PublicJobQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(/^\d+$/, { message: 'Prodi tidak valid.' }) prodi?: string;
}

class JobSearchQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsEnum(WorkMode) workMode?: WorkMode;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @Transform(({ value }) => value === 'true') matchingOnly?: boolean;
}

@Controller('employer/jobs')
@Roles('employer')
@UseGuards(CompanyApprovedGuard)
export class EmployerJobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  list(@CompanyId() companyId: bigint) {
    return this.jobs.listForCompany(companyId);
  }

  /** Tambah keahlian di luar daftar master langsung dari form lowongan. */
  @Throttle({ default: { limit: 30, ttl: 3_600_000 } })
  @Post('skills')
  addSkill(@Body() dto: NewSkillDto) {
    return this.jobs.addSkill(dto.name);
  }

  @Post()
  create(@CompanyId() companyId: bigint, @CurrentUser() user: AuthUser, @Body() dto: JobDto) {
    return this.jobs.create(companyId, user.id, dto);
  }

  @Get(':id')
  get(@CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.jobs.getForCompany(companyId, id);
  }

  @Put(':id')
  update(@CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: UpdateJobDto) {
    return this.jobs.update(companyId, id, dto);
  }

  @Post(':id/publish')
  publish(@CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.jobs.publish(companyId, id);
  }

  @Post(':id/close')
  close(@CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.jobs.close(companyId, id);
  }
}

@Controller('alumni/jobs')
@Roles('alumni')
@UseGuards(TracerCompletedGuard)
export class AlumniJobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  search(@CurrentUser() user: AuthUser, @Query() q: JobSearchQuery) {
    return this.jobs.searchForAlumni(user.id, q);
  }

  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.jobs.detailForAlumni(user.id, id);
  }
}

/** Halaman publik "Loker & Rekrutmen": siapa saja bisa melihat, melamar tetap wajib masuk sebagai alumni. */
@Controller('public/jobs')
@Public()
export class PublicJobsController {
  constructor(private readonly jobs: JobsService) {}

  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @Get()
  list(@Query() q: PublicJobQuery) {
    return this.jobs.publicListing({ q: q.q, studyProgramId: q.prodi ? BigInt(q.prodi) : undefined });
  }
}

/** Super admin mengelola loker atas nama perusahaan mitra (mis. info dari perusahaan yang dikirim lewat surat). */
@Controller('admin/jobs')
@Roles('super_admin')
export class AdminJobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  list() {
    return this.jobs.listAll();
  }

  @Get('companies')
  companies() {
    return this.jobs.approvedCompanies();
  }

  @Post('skills')
  addSkill(@Body() dto: NewSkillDto) {
    return this.jobs.addSkill(dto.name);
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: AdminJobDto) {
    const { companyId, ...input } = dto;
    if (typeof companyId !== 'bigint') throw new BadRequestException('Perusahaan tidak valid.');
    await this.jobs.assertCompanyApproved(companyId);
    return this.jobs.create(companyId, user.id, input);
  }

  @Get(':id')
  async get(@Param('id', ParseBigIntPipe) id: bigint) {
    return this.jobs.getForCompany(await this.jobs.companyIdOf(id), id);
  }

  /** Perubahan oleh super admin tidak memicu verifikasi ulang: ia sendiri verifikatornya. */
  @Put(':id')
  async update(@Param('id', ParseBigIntPipe) id: bigint, @Body() dto: UpdateJobDto) {
    return this.jobs.update(await this.jobs.companyIdOf(id), id, dto, 'admin');
  }

  /** Langsung tayang (termasuk menyetujui lowongan yang sedang menunggu verifikasi). */
  @Post(':id/publish')
  async publish(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const companyId = await this.jobs.companyIdOf(id);
    await this.jobs.assertCompanyApproved(companyId);
    return this.jobs.publish(companyId, id, 'admin', user.id);
  }

  @Post(':id/close')
  async close(@Param('id', ParseBigIntPipe) id: bigint) {
    return this.jobs.close(await this.jobs.companyIdOf(id), id);
  }
}

class ReviewDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

/** Verifikasi lowongan perusahaan sebelum tayang (admin tingkat universitas & super admin). */
@Controller('admin/job-reviews')
@Roles('admin_tracer', 'super_admin')
export class AdminJobReviewController {
  constructor(private readonly jobs: JobsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.jobs.listForReview(user);
  }

  @Post(':id/:decision(approve|reject)')
  review(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Param('decision') decision: 'approve' | 'reject',
    @Body() dto: ReviewDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.jobs.review(user, id, decision, dto.note, meta);
  }
}
