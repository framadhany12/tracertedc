import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { CompanyStatus } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Public, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { CompaniesService } from './companies.service';

class RegisterDto {
  @IsString() @MinLength(3) @MaxLength(150) picName: string;
  @IsEmail({}, { message: 'Format email tidak valid.' }) email: string;
  @IsOptional() @Matches(/^62\d{8,13}$/, { message: 'Nomor HP pakai format 62xxxxxxxxxx.' }) phone?: string;
  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter.' })
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'Kata sandi harus memuat huruf dan angka.' })
  password: string;
  @IsString() @MinLength(2) @MaxLength(200) companyName: string;
  @IsOptional() @Matches(/^\d{13}$/, { message: 'NIB terdiri dari 13 digit.' }) nib?: string;
}

class CompanyProfileDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(100) industry?: string;
  @IsOptional() @Matches(/^\d{13}$/, { message: 'NIB terdiri dari 13 digit.' }) nib?: string;
  @IsOptional() @IsString() @MaxLength(30) npwp?: string;
  @IsOptional() @IsString() @MaxLength(1000) address?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
}

class ReasonDto {
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

class CompanyListQuery {
  @IsOptional() @IsEnum(CompanyStatus) status?: CompanyStatus;
}

@Controller('employer')
export class EmployerCompanyController {
  constructor(private readonly companies: CompaniesService) {}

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
}

@Controller('admin/companies')
@Roles('admin_tracer', 'super_admin')
export class AdminCompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() q: CompanyListQuery) {
    return this.companies.listForAdmin(user, q.status);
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
