import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { TracerStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { RemindersService } from './reminders.service';
import { AnswerValue, TracerService } from './tracer.service';

class AnswerDto {
  @IsString() questionId: string;
  // Tipe dicek per pertanyaan di service (teks, angka, tanggal, atau id opsi).
  @IsOptional() value: AnswerValue;
}

class SaveAnswersDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => AnswerDto) answers: AnswerDto[];
}

class ReopenDto {
  @IsString() @MinLength(5) @MaxLength(255) reason: string;
}

class ResponsesQuery {
  @IsOptional() @IsEnum(TracerStatus) status?: TracerStatus;
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) studyProgramId?: bigint;
}

class ReminderDto {
  @IsArray() @ArrayMinSize(1) @IsEnum(TracerStatus, { each: true }) targetStatuses: TracerStatus[];
  /** Hanya email; pengiriman WhatsApp sudah dihapus. */
  @IsArray() @ArrayMinSize(1) @IsIn(['email'], { each: true, message: 'Pengingat hanya bisa dikirim lewat email.' }) channels: 'email'[];
  @IsOptional() @Transform(({ value }) => (value ? BigInt(value) : undefined)) studyProgramId?: bigint;
}

@Controller('alumni/tracer')
@Roles('alumni')
export class AlumniTracerController {
  constructor(private readonly tracer: TracerService) {}

  @Get('current')
  current(@CurrentUser() user: AuthUser) {
    return this.tracer.current(user.id);
  }

  @Put(':responseId/answers')
  save(@CurrentUser() user: AuthUser, @Param('responseId', ParseBigIntPipe) id: bigint, @Body() dto: SaveAnswersDto) {
    return this.tracer.saveAnswers(user.id, id, dto.answers);
  }

  @Post(':responseId/submit')
  submit(@CurrentUser() user: AuthUser, @Param('responseId', ParseBigIntPipe) id: bigint) {
    return this.tracer.submit(user.id, id);
  }

  /** Mulai memperbarui jawaban yang sudah terkirim (menambah riwayat, bukan menimpa). */
  @Post(':responseId/revision')
  startRevision(@CurrentUser() user: AuthUser, @Param('responseId', ParseBigIntPipe) id: bigint) {
    return this.tracer.startRevision(user.id, id);
  }

  @Post(':responseId/revision/cancel')
  cancelRevision(@CurrentUser() user: AuthUser, @Param('responseId', ParseBigIntPipe) id: bigint) {
    return this.tracer.cancelRevision(user.id, id);
  }

  @Get(':responseId/revisions')
  revisions(@CurrentUser() user: AuthUser, @Param('responseId', ParseBigIntPipe) id: bigint) {
    return this.tracer.ownRevisions(user.id, id);
  }
}

/** Status akses portal alumni: profil lengkap + kuesioner terkirim. */
@Controller('alumni/access')
@Roles('alumni')
export class AlumniAccessController {
  constructor(private readonly tracer: TracerService) {}

  @Get()
  access(@CurrentUser() user: AuthUser) {
    return this.tracer.accessGate(user.id);
  }
}

@Controller('admin')
@Roles('admin_tracer', 'super_admin')
export class AdminTracerController {
  constructor(
    private readonly tracer: TracerService,
    private readonly reminders: RemindersService,
  ) {}

  @Post('tracer-periods/:id/reminders')
  remind(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ReminderDto, @ReqMeta() meta: RequestMeta) {
    return this.reminders.run(id, dto, user, meta);
  }

  @Get('tracer-periods/:id/reminder-campaigns')
  campaigns(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.reminders.history(user, id);
  }

  @Get('tracer-periods')
  periods() {
    return this.tracer.listPeriods();
  }

  @Post('tracer-periods/:id/activate')
  activate(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.tracer.activate(user, id, meta);
  }

  @Post('tracer-periods/:id/close')
  close(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @ReqMeta() meta: RequestMeta) {
    return this.tracer.close(user, id, meta);
  }

  @Get('tracer-periods/:id/monitoring')
  monitoring(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.tracer.monitoring(user, id);
  }

  @Get('tracer-periods/:id/responses')
  responses(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Query() q: ResponsesQuery) {
    return this.tracer.responses(user, id, q);
  }

  @Post('tracer-responses/:id/reopen')
  reopen(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Body() dto: ReopenDto,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.tracer.reopen(user, id, dto.reason, meta);
  }

  /** Riwayat pengisian satu alumni (semua revisi yang pernah dikirim). */
  @Get('tracer-responses/:id/revisions')
  revisions(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.tracer.adminRevisions(user, id);
  }
}
