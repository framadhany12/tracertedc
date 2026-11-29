import { BigIntField } from '../../common/bigint-field';
import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post, Put, Query } from '@nestjs/common';
import { AdminScopeLevel, Channel, StudyProgramLevel } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { SuperAdminService } from './super-admin.service';

const toBigInt = ({ value }: { value: unknown }) => (value === undefined || value === null || value === '' ? undefined : BigInt(value as string));
const toBigIntOrNull = ({ value }: { value: unknown }) => (value === undefined || value === null || value === '' ? null : BigInt(value as string));

class StudyProgramDto {
  @IsString() @Matches(/^\d{5}$/, { message: 'Kode prodi PDDikti 5 digit.' }) pddiktiCode: string;
  @IsString() @MinLength(3) @MaxLength(150) name: string;
  @IsEnum(StudyProgramLevel, { message: 'Jenjang harus D3 atau D4.' }) level: StudyProgramLevel;
  /** Jurusan yang menaungi prodi ini (wajib). */
  @BigIntField() departmentId: bigint;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class DepartmentDto {
  @IsString() @MinLength(3, { message: 'Nama jurusan minimal 3 karakter.' }) @MaxLength(150) name: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class SkillDto {
  @IsString() @MinLength(1) @MaxLength(100) name: string;
}

class SalaryRangeDto {
  @IsString() @MinLength(1) @MaxLength(100) label: string;
  @BigIntField() minAmount: bigint;
  @IsOptional() @Transform(toBigIntOrNull) maxAmount: bigint | null;
  @IsOptional() @IsString() @MaxLength(20) kemdiktiCode?: string;
  @IsInt() @Min(0) sortOrder: number;
}

class WageDto {
  @IsString() @MinLength(3) @MaxLength(100) province: string;
  @IsInt() @Min(2000) @Max(2100) year: number;
  @BigIntField() amount: bigint;
}

class ScopeDto {
  @IsEnum(AdminScopeLevel) scopeLevel: AdminScopeLevel;
  @IsOptional() @Transform(toBigInt) studyProgramId?: bigint;
  @IsOptional() @Transform(toBigInt) departmentId?: bigint;
}

class ScopesDto {
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ScopeDto) scopes: ScopeDto[];
}

class AdminPasswordDto {
  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter.' })
  @MaxLength(100)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'Kata sandi harus memuat huruf dan angka.' })
  password: string;
}

class AdminDto extends ScopesDto {
  @IsString() @MinLength(3) @MaxLength(150) name: string;
  @IsEmail() email: string;
  /** Diisi = verifikasi manual: akun langsung aktif dengan sandi sementara (tanpa email aktivasi). */
  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter.' })
  @MaxLength(100)
  @Matches(/(?=.*[A-Za-z])(?=.*\d)/, { message: 'Kata sandi harus memuat huruf dan angka.' })
  password?: string;
}

class StatusDto {
  @IsBoolean() suspended: boolean;
}

class SettingDto {
  @IsDefined() value: string | number | boolean | Record<string, unknown> | unknown[];
}

class TemplateDto {
  @IsOptional() @IsString() @MaxLength(200) subject?: string;
  @IsString() @MinLength(5) @MaxLength(5000) body: string;
  @IsBoolean() isActive: boolean;
}

class AuditQuery {
  @IsOptional() @IsString() @MaxLength(100) action?: string;
  @IsOptional() @Transform(toBigInt) userId?: bigint;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

@Controller('super-admin')
@Roles('super_admin')
export class SuperAdminController {
  constructor(private readonly svc: SuperAdminService) {}

  @Get('dashboard') dashboard() { return this.svc.dashboard(); }
  @Get('messages/failed') failedMessages() { return this.svc.failedMessages(); }

  @Get('departments') departments() { return this.svc.departments(); }
  @Post('departments') createDepartment(@CurrentUser() u: AuthUser, @Body() d: DepartmentDto, @ReqMeta() m: RequestMeta) { return this.svc.saveDepartment(u, null, d, m); }
  @Put('departments/:id') updateDepartment(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() d: DepartmentDto, @ReqMeta() m: RequestMeta) { return this.svc.saveDepartment(u, id, d, m); }
  @Delete('departments/:id') removeDepartment(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() m: RequestMeta) { return this.svc.removeDepartment(u, id, m); }

  @Get('study-programs') studyPrograms() { return this.svc.studyPrograms(); }
  @Post('study-programs') createProgram(@CurrentUser() u: AuthUser, @Body() d: StudyProgramDto, @ReqMeta() m: RequestMeta) { return this.svc.saveStudyProgram(u, null, d, m); }
  @Put('study-programs/:id') updateProgram(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() d: StudyProgramDto, @ReqMeta() m: RequestMeta) { return this.svc.saveStudyProgram(u, id, d, m); }
  @Delete('study-programs/:id') removeProgram(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() m: RequestMeta) { return this.svc.removeStudyProgram(u, id, m); }

  @Get('skills') skills() { return this.svc.skills(); }
  @Post('skills') createSkill(@Body() d: SkillDto) { return this.svc.saveSkill(null, d.name); }
  @Put('skills/:id') updateSkill(@Param('id', ParseBigIntPipe) id: bigint, @Body() d: SkillDto) { return this.svc.saveSkill(id, d.name); }
  @Delete('skills/:id') @HttpCode(204) async removeSkill(@Param('id', ParseBigIntPipe) id: bigint) { await this.svc.removeSkill(id); }

  @Get('salary-ranges') salaryRanges() { return this.svc.salaryRanges(); }
  @Post('salary-ranges') createRange(@Body() d: SalaryRangeDto) { return this.svc.saveSalaryRange(null, d); }
  @Put('salary-ranges/:id') updateRange(@Param('id', ParseBigIntPipe) id: bigint, @Body() d: SalaryRangeDto) { return this.svc.saveSalaryRange(id, d); }
  @Delete('salary-ranges/:id') @HttpCode(204) async removeRange(@Param('id', ParseBigIntPipe) id: bigint) { await this.svc.removeSalaryRange(id); }

  @Get('minimum-wages') wages() { return this.svc.minimumWages(); }
  @Put('minimum-wages') saveWage(@Body() d: WageDto) { return this.svc.saveMinimumWage(d); }
  @Delete('minimum-wages/:id') @HttpCode(204) async removeWage(@Param('id', ParseBigIntPipe) id: bigint) { await this.svc.removeMinimumWage(id); }

  @Get('admins') admins() { return this.svc.admins(); }
  @Post('admins') createAdmin(@CurrentUser() u: AuthUser, @Body() d: AdminDto, @ReqMeta() m: RequestMeta) { return this.svc.createAdmin(u, d, m); }
  @Put('admins/:id/scopes') scopes(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() d: ScopesDto, @ReqMeta() m: RequestMeta) { return this.svc.setScopes(u, id, d.scopes, m); }
  @Put('admins/:id/password') setPassword(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() d: AdminPasswordDto, @ReqMeta() m: RequestMeta) { return this.svc.setAdminPassword(u, id, d.password, m); }
  @Delete('admins/:id') removeAdmin(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() m: RequestMeta) { return this.svc.removeAdmin(u, id, m); }
  @Post('users/:id/status') status(@CurrentUser() u: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() d: StatusDto, @ReqMeta() m: RequestMeta) { return this.svc.setStatus(u, id, d.suspended, m); }

  @Get('settings') settings() { return this.svc.settingsList(); }
  @Put('settings/:key') saveSetting(@CurrentUser() u: AuthUser, @Param('key') key: string, @Body() d: SettingDto, @ReqMeta() m: RequestMeta) { return this.svc.saveSetting(u, key, d.value as never, m); }

  @Get('message-templates') templates() { return this.svc.templates(); }
  @Put('message-templates/:code/:channel') saveTemplate(@Param('code') code: string, @Param('channel') channel: Channel, @Body() d: TemplateDto) { return this.svc.saveTemplate(code, channel, d); }

  @Get('audit-logs') audit(@Query() q: AuditQuery) { return this.svc.auditLogs(q); }
}

@Module({ controllers: [SuperAdminController], providers: [SuperAdminService] })
export class SuperAdminModule {}
