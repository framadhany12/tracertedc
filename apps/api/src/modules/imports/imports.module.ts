import { Body, Controller, Get, Module, Param, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import type { Response } from 'express';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { UniversityScopeGuard } from '../../common/guards/university-scope.guard';
import { ParseBigIntPipe } from '../../common/ids';
import { AccountsService } from '../auth/accounts.service';
import { ImportsService } from './imports.service';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const toBigInt = ({ value }: { value: unknown }) => (value === undefined || value === '' ? undefined : BigInt(value as string));
const toBigIntArray = ({ value }: { value: unknown }) => (Array.isArray(value) ? value.map((v) => BigInt(v)) : value);

class AlumniQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Transform(toBigInt) studyProgramId?: bigint;
  @IsOptional() @Transform(({ value }) => (value ? Number(value) : undefined)) @IsInt() graduationYear?: number;
  @IsOptional() @IsEnum(['none', 'pending', 'active']) account?: string;
  @IsOptional() @Transform(({ value }) => value === 'true') @IsBoolean() contactMissing?: boolean;
  @IsOptional() @Transform(toBigInt) importBatchId?: bigint;
  @IsOptional() @Transform(({ value }) => Number(value)) @IsInt() @Min(1) page?: number;
}

/** Tautan aktivasi dikirim lewat email saja. */
class AccountsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000) @Transform(toBigIntArray) alumniIds: bigint[];
}

class AlumniIdsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(2000) @Transform(toBigIntArray) alumniIds: bigint[];
}

class ManualActivationDto {
  @IsString() @MinLength(8) @MaxLength(100) password: string;
}

function sendXlsx(res: Response, name: string, buffer: Buffer) {
  res.setHeader('Content-Type', XLSX);
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.send(buffer);
}

@Controller('admin')
@Roles('admin_tracer', 'super_admin')
@UseGuards(UniversityScopeGuard)
export class AdminAlumniController {
  constructor(
    private readonly imports: ImportsService,
    private readonly accounts: AccountsService,
  ) {}

  @Get('import-template')
  async template(@Res() res: Response) {
    sendXlsx(res, 'template-impor-alumni.xlsx', await this.imports.template());
  }

  @Get('import-batches')
  batches(@CurrentUser() user: AuthUser) {
    return this.imports.list(user);
  }

  @Post('import-batches')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 20 * 1024 * 1024 } }))
  upload(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File, @ReqMeta() meta: RequestMeta) {
    return this.imports.upload(user, file, meta);
  }

  @Get('import-batches/:id')
  batch(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.imports.detail(user, id);
  }

  @Post('import-batches/:id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.imports.confirm(user, id, meta);
  }

  @Post('import-batches/:id/cancel')
  cancel(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.imports.cancel(user, id);
  }

  @Get('import-batches/:id/errors')
  async errors(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Res() res: Response) {
    sendXlsx(res, `error-impor-${id}.xlsx`, await this.imports.errorReport(user, id));
  }

  @Get('alumni')
  alumni(@CurrentUser() user: AuthUser, @Query() q: AlumniQuery) {
    return this.accounts.listAlumni(user, q);
  }

  @Post('accounts/generate')
  generate(@CurrentUser() user: AuthUser, @Body() dto: AccountsDto, @ReqMeta() meta: RequestMeta) {
    return this.accounts.generate(user, dto.alumniIds, meta);
  }

  @Post('accounts/resend')
  resend(@CurrentUser() user: AuthUser, @Body() dto: AccountsDto, @ReqMeta() meta: RequestMeta) {
    return this.accounts.resend(user, dto.alumniIds, meta);
  }

  @Post('alumni/delete')
  remove(@CurrentUser() user: AuthUser, @Body() dto: AlumniIdsDto, @ReqMeta() meta: RequestMeta) {
    return this.accounts.deleteAlumni(user, dto.alumniIds, meta);
  }

  @Post('alumni/:id/manual-activation')
  manualActivation(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ManualActivationDto, @ReqMeta() meta: RequestMeta) {
    return this.accounts.manualActivate(user, id, dto.password, meta);
  }

  @Get('deliveries/failed')
  failed(@CurrentUser() user: AuthUser) {
    return this.accounts.failedDeliveries(user);
  }
}

@Module({ controllers: [AdminAlumniController], providers: [ImportsService], exports: [ImportsService] })
export class ImportsModule {}
