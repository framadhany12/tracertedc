import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { OmitType } from '@nestjs/mapped-types';
import { Throttle } from '@nestjs/throttler';
import { CompanyStatus, CooperationStatus, CooperationType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateBy,
  ValidateNested,
} from 'class-validator';
import { AuthUser, CurrentUser, Public, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { CompaniesService } from './companies.service';
import { CooperationService } from './cooperation.service';

/** Id non-angka dibiarkan apa adanya supaya validator menolaknya dengan 422, bukan SyntaxError 500 dari BigInt(). */
const toBigIntArray = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v) => (typeof v === 'string' || typeof v === 'number') && /^\d+$/.test(String(v)) ? BigInt(v) : v) : value;
const IsIdArray = () =>
  ValidateBy({
    name: 'isIdArray',
    validator: { validate: (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'bigint'), defaultMessage: () => 'Id prodi tidak valid.' },
  });

const PHONE = /^\+?[0-9][0-9 -]{7,18}$/;
const PHONE_MESSAGE = 'Nomor kontak hanya angka, minimal 8 digit (contoh 62812xxxxxxx atau 022xxxxxxx).';

class RegisterDto {
  @IsString() @MinLength(3) @MaxLength(150) picName: string;
  @IsEmail({}, { message: 'Format email tidak valid.' }) email: string;
  @IsOptional() @Matches(/^62\d{8,13}$/, { message: 'Nomor HP pakai format 62xxxxxxxxxx.' }) phone?: string;
  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter.' })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'Kata sandi harus memuat huruf dan angka.' })
  password: string;
  @IsString() @MinLength(2) @MaxLength(200) companyName: string;
}

class CompanyProfileDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(100) industry?: string;
  @IsOptional() @IsString() @MaxLength(30) npwp?: string;
  @IsOptional() @IsString() @MaxLength(1000) address?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsString() @MaxLength(150) contactName?: string;
  @IsOptional() @IsString() @MaxLength(100) contactPosition?: string;
  @IsOptional() @IsEmail({}, { message: 'Format email korespondensi tidak valid.' }) @MaxLength(150) contactEmail?: string;
  @IsOptional() @Matches(PHONE, { message: PHONE_MESSAGE }) contactPhone?: string;
  /** Peminatan prodi yang dibutuhkan perusahaan. Dikirim utuh; daftar lama diganti. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Transform(toBigIntArray)
  @IsIdArray()
  studyProgramIds?: bigint[];
}

/** Akun login yang dibuatkan admin; sandi sementara wajib diganti saat pertama masuk. */
class CompanyAccountDto {
  @IsString() @MinLength(3, { message: 'Nama penanggung jawab minimal 3 karakter.' }) @MaxLength(150) name: string;
  @IsEmail({}, { message: 'Format email akun tidak valid.' }) @MaxLength(150) email: string;
  @IsOptional() @Matches(/^62\d{8,13}$/, { message: 'Nomor HP pakai format 62xxxxxxxxxx.' }) phone?: string;
  @IsString()
  @MinLength(8, { message: 'Sandi sementara minimal 8 karakter.' })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'Sandi sementara harus memuat huruf dan angka.' })
  password: string;
}

/** Perusahaan yang didaftarkan admin: nama wajib, sisanya bisa dilengkapi perusahaan kemudian. */
// OmitType membuang @IsOptional() bawaan pada name; tanpa itu nama kosong lolos validasi.
class AdminCompanyDto extends OmitType(CompanyProfileDto, ['name'] as const) {
  // Dekorator paling kanan dilaporkan lebih dulu: pesan 'wajib diisi' muncul saat nama kosong.
  @MaxLength(200, { message: 'Nama perusahaan maksimal 200 karakter.' }) @MinLength(2, { message: 'Nama perusahaan minimal 2 karakter.' }) @IsString({ message: 'Nama perusahaan wajib diisi.' })
  name: string;
  @IsOptional() @ValidateNested() @Type(() => CompanyAccountDto) account?: CompanyAccountDto;
}

class ResetPasswordDto {
  @IsString()
  @MinLength(8, { message: 'Sandi sementara minimal 8 karakter.' })
  @MaxLength(100)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'Sandi sementara harus memuat huruf dan angka.' })
  password: string;
}

class ReasonDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

class CompanyListQuery {
  @IsOptional() @IsEnum(CompanyStatus) status?: CompanyStatus;
}

class CooperationDto {
  /**
   * Boleh lebih dari satu jenis; duplikat diabaikan di service.
   * Urutan dekorator disengaja: class-validator melapor dari bawah ke atas, jadi pesan "pilih minimal satu" muncul lebih dulu.
   */
  @IsEnum(CooperationType, { each: true, message: 'Jenis kerja sama tidak dikenal.' })
  @ArrayMaxSize(6)
  @ArrayMinSize(1, { message: 'Pilih minimal satu jenis kerja sama.' })
  @IsArray({ message: 'Pilih minimal satu jenis kerja sama.' })
  types: CooperationType[];
  @IsString() @MinLength(5, { message: 'Judul minimal 5 karakter.' }) @MaxLength(200) title: string;
  @IsString() @MinLength(20, { message: 'Uraikan rencana kerja sama minimal 20 karakter.' }) @MaxLength(5000) description: string;
  @IsOptional() @IsDateString({}, { message: 'Tanggal mulai tidak valid.' }) proposedStartDate?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @Transform(toBigIntArray) @IsIdArray()
  studyProgramIds?: bigint[];
}

class CooperationDecisionDto {
  @IsEnum(['in_review', 'accepted', 'rejected'] as const, { message: 'Status tujuan tidak valid.' }) status: 'in_review' | 'accepted' | 'rejected';
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

class CooperationListQuery {
  @IsOptional() @IsEnum(CooperationStatus) status?: CooperationStatus;
}

@Controller('employer')
export class EmployerCompanyController {
  constructor(
    private readonly companies: CompaniesService,
    private readonly cooperation: CooperationService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    const user = await this.companies.register(dto);
    return { user, next: 'Cek email Anda untuk tautan verifikasi, lalu masuk dengan email dan kata sandi yang baru dibuat.' };
  }

  @Roles('employer')
  @Get('company')
  mine(@CurrentUser() user: AuthUser) {
    return this.companies.mine(user.id);
  }

  @Roles('employer')
  @Put('company')
  update(@CurrentUser() user: AuthUser, @Body() dto: CompanyProfileDto) {
    return this.companies.update(user.id, dto);
  }

  @Roles('employer')
  @Post('company/submit')
  submit(@CurrentUser() user: AuthUser) {
    return this.companies.submit(user.id);
  }

  @Roles('employer')
  @Get('cooperation')
  listCooperation(@CurrentUser() user: AuthUser) {
    return this.cooperation.listMine(user.id);
  }

  @Roles('employer')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('cooperation')
  createCooperation(@CurrentUser() user: AuthUser, @Body() dto: CooperationDto) {
    return this.cooperation.create(user.id, dto);
  }

  @Roles('employer')
  @Post('cooperation/:id/cancel')
  cancelCooperation(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.cooperation.cancel(user.id, id);
  }
}

@Controller('admin/companies')
@Roles('admin_tracer', 'super_admin')
export class AdminCompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: CompanyListQuery) {
    return this.companies.listForAdmin(user, q.status);
  }

  /** Input perusahaan langsung oleh admin; langsung terverifikasi. */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: AdminCompanyDto, @ReqMeta() meta: RequestMeta) {
    return this.companies.adminCreate(user, dto, meta);
  }

  @Post(':id/account')
  createAccount(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: CompanyAccountDto, @ReqMeta() meta: RequestMeta) {
    return this.companies.adminCreateAccount(user, id, dto, meta);
  }

  /** Reset sandi akun anggota perusahaan; sandi sementara wajib diganti saat masuk. */
  @Post(':id/members/:userId/password')
  resetPassword(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Param('userId', ParseBigIntPipe) userId: bigint,
    @Body() dto: ResetPasswordDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.companies.adminResetMemberPassword(user, id, userId, dto.password, meta);
  }

  @Post(':id/:action(approve|reject|suspend|restore)')
  transition(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Param('action') action: 'approve' | 'reject' | 'suspend' | 'restore',
    @Body() dto: ReasonDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.companies.transition(user, id, action, dto.reason, meta);
  }
}

@Controller('admin/cooperation')
@Roles('admin_tracer', 'super_admin')
export class AdminCooperationController {
  constructor(private readonly cooperation: CooperationService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: CooperationListQuery) {
    return this.cooperation.listForAdmin(user, q.status);
  }

  @Post(':id/decision')
  decide(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Body() dto: CooperationDecisionDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.cooperation.decide(user, id, dto.status, dto.note, meta);
  }
}

