import { Body, Controller, Delete, Get, Module, Param, Post, Put, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { PartialType } from '@nestjs/mapped-types';
import { Throttle } from '@nestjs/throttler';
import { SeminarMode, SeminarParticipantType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { Equals, IsBoolean, IsDate, IsEmail, IsEnum, IsInt, IsOptional, IsString, IsUrl, Matches, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { AuthUser, CurrentUser, Public, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { CompanyId } from '../../common/decorators/company-id';
import { TracerCompletedGuard } from '../../common/guards/tracer-completed.guard';
import { CompanyApprovedGuard } from '../../common/guards/company-approved.guard';
import { ParseBigIntPipe } from '../../common/ids';
import { MAX_UPLOAD_BYTES, StorageService } from '../../infra/storage.service';
import { CompaniesModule } from '../companies/companies.module';
import { CompanyActor, SeminarActorCtx, SeminarsService } from './seminars.service';

const emptyToNull = ({ value }: { value: unknown }) => (value === '' ? null : value);

class SeminarDto {
  @IsString() @MinLength(5, { message: 'Judul minimal 5 karakter.' }) @MaxLength(200) title: string;
  @IsString() @MinLength(20, { message: 'Deskripsi minimal 20 karakter.' }) @MaxLength(10000) description: string;
  @IsOptional() @Transform(emptyToNull) @IsString() @MaxLength(300) speaker?: string | null;
  @Type(() => Date) @IsDate({ message: 'Waktu mulai tidak valid.' }) startsAt: Date;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate() endsAt?: Date | null;
  @IsEnum(SeminarMode) mode: SeminarMode;
  @IsOptional() @Transform(emptyToNull) @IsString() @MaxLength(300) location?: string | null;
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsUrl({ require_protocol: true }, { message: 'Tautan pertemuan harus diawali https://' })
  @MaxLength(500)
  meetingUrl?: string | null;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @IsInt() @Min(1) quota?: number | null;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @Type(() => Date) @IsDate() registrationDeadline?: Date | null;
}

class UpdateSeminarDto extends PartialType(SeminarDto) {}

class RegisterDto {
  @IsString() @MinLength(3, { message: 'Nama minimal 3 karakter.' }) @MaxLength(150) name: string;
  @IsEmail({}, { message: 'Format email tidak valid.' }) @MaxLength(150) email: string;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @Matches(/^\+?[0-9][0-9 -]{7,18}$/, { message: 'Nomor HP hanya angka, minimal 8 digit.' })
  phone?: string;
  @IsOptional() @IsString() @MaxLength(200) institution?: string;
  @IsEnum(SeminarParticipantType, { message: 'Pilih kategori peserta.' }) participantType: SeminarParticipantType;
  /** Persetujuan pemrosesan data pribadi (UU PDP). */
  @IsBoolean() @Equals(true, { message: 'Setujui pemrosesan data untuk mendaftar.' }) consent: boolean;
}

@Controller('public/seminars')
@Public()
export class PublicSeminarsController {
  constructor(
    private readonly seminars: SeminarsService,
    private readonly storage: StorageService,
  ) {}

  @Get()
  list() {
    return this.seminars.listPublic();
  }

  /** Gambar flyer disajikan inline dengan tipe tetap dari server dan nosniff, jadi tidak bisa dipakai menyisipkan HTML/skrip. */
  @Get(':id/flyer')
  async flyer(@Param('id', ParseBigIntPipe) id: bigint, @Res() res: Response) {
    const { path, mime } = await this.seminars.flyer(id);
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=86400');
    this.storage.stream(path).on('error', () => res.status(404).end()).pipe(res);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post(':id/register')
  register(@Param('id', ParseBigIntPipe) id: bigint, @Body() dto: RegisterDto) {
    const { consent: _consent, ...input } = dto;
    return this.seminars.register(id, input);
  }
}

class DecisionDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

const sendXlsx = (res: Response, { buffer, filename }: { buffer: Buffer; filename: string }) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
};
const flyerUpload = FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } });

@Controller('admin/seminars')
@Roles('admin_tracer', 'super_admin')
export class AdminSeminarsController {
  constructor(private readonly seminars: SeminarsService) {}

  private actor = (user: AuthUser): SeminarActorCtx => ({ kind: 'admin', user });

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.seminars.listForAdmin(user);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: SeminarDto, @ReqMeta() meta: RequestMeta) {
    return this.seminars.create(this.actor(user), dto, meta);
  }

  @Put(':id')
  update(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: UpdateSeminarDto, @ReqMeta() meta: RequestMeta) {
    return this.seminars.update(this.actor(user), id, dto, meta);
  }

  /** publish: tayangkan draf kampus atau setujui usulan perusahaan; reject: tolak usulan (alasan wajib). */
  @Post(':id/:action(publish|reject|cancel)')
  setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Param('action') action: 'publish' | 'reject' | 'cancel',
    @Body() dto: DecisionDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    const to = ({ publish: 'published', reject: 'rejected', cancel: 'cancelled' } as const)[action];
    return this.seminars.setStatus(user, id, to, dto.note, meta);
  }

  /** Pulihkan seminar yang dibatalkan (lihat restoreTarget untuk status tujuannya). */
  @Post(':id/restore')
  restore(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.restore(user, id, meta);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.remove(this.actor(user), id, meta);
  }

  @Get(':id/registrations')
  registrations(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.seminars.registrations(this.actor(user), id);
  }

  @Get(':id/registrations/export')
  async exportRegistrations(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta, @Res() res: Response) {
    sendXlsx(res, await this.seminars.exportRegistrations(this.actor(user), id, meta));
  }

  @Post(':id/flyer')
  @UseInterceptors(flyerUpload)
  setFlyer(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @UploadedFile() file: Express.Multer.File | undefined, @ReqMeta() meta: RequestMeta) {
    return this.seminars.setFlyer(this.actor(user), id, file, meta);
  }

  @Delete(':id/flyer')
  removeFlyer(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.removeFlyer(this.actor(user), id, meta);
  }
}

/** Perusahaan terverifikasi mengusulkan seminar; tayang di halaman publik hanya setelah disetujui admin. */
@Controller('employer/seminars')
@Roles('employer')
@UseGuards(CompanyApprovedGuard)
export class EmployerSeminarsController {
  constructor(private readonly seminars: SeminarsService) {}

  private actor = (user: AuthUser, companyId: bigint): CompanyActor => ({ kind: 'company', user, companyId });

  @Get()
  list(@CompanyId() companyId: bigint) {
    return this.seminars.listForCompany(companyId);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Body() dto: SeminarDto, @ReqMeta() meta: RequestMeta) {
    return this.seminars.create(this.actor(user, companyId), dto, meta);
  }

  @Put(':id')
  update(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: UpdateSeminarDto, @ReqMeta() meta: RequestMeta) {
    return this.seminars.update(this.actor(user, companyId), id, dto, meta);
  }

  @Post(':id/submit')
  submit(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.submit(this.actor(user, companyId), id, meta);
  }

  @Post(':id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.withdraw(this.actor(user, companyId), id, meta);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.remove(this.actor(user, companyId), id, meta);
  }

  @Get(':id/registrations')
  registrations(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.seminars.registrations(this.actor(user, companyId), id);
  }

  @Get(':id/registrations/export')
  async exportRegistrations(
    @CurrentUser() user: AuthUser,
    @CompanyId() companyId: bigint,
    @Param('id', ParseBigIntPipe) id: bigint,
    @ReqMeta() meta: RequestMeta,
    @Res() res: Response,
  ) {
    sendXlsx(res, await this.seminars.exportRegistrations(this.actor(user, companyId), id, meta));
  }

  @Post(':id/flyer')
  @UseInterceptors(flyerUpload)
  setFlyer(
    @CurrentUser() user: AuthUser,
    @CompanyId() companyId: bigint,
    @Param('id', ParseBigIntPipe) id: bigint,
    @UploadedFile() file: Express.Multer.File | undefined,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.seminars.setFlyer(this.actor(user, companyId), id, file, meta);
  }

  @Delete(':id/flyer')
  removeFlyer(@CurrentUser() user: AuthUser, @CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.seminars.removeFlyer(this.actor(user, companyId), id, meta);
  }
}

/** Seminar terbuka untuk semua alumni; tidak dikunci kuesioner tracer seperti job portal. */
@Controller('alumni/seminars')
@Roles('alumni')
@UseGuards(TracerCompletedGuard) // profil lengkap + kuesioner terkirim
export class AlumniSeminarsController {
  constructor(private readonly seminars: SeminarsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.seminars.listForAlumni(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':id/register')
  register(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.seminars.registerAlumni(user.id, id);
  }
}

@Module({
  imports: [CompaniesModule],
  controllers: [PublicSeminarsController, AdminSeminarsController, EmployerSeminarsController, AlumniSeminarsController],
  providers: [SeminarsService],
})
export class SeminarsModule {}
