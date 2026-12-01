import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApplicationStatus, InterviewMode } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsDate, IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { CompanyId } from '../../common/decorators/company-id';
import { CompanyApprovedGuard } from '../../common/guards/company-approved.guard';
import { TracerCompletedGuard } from '../../common/guards/tracer-completed.guard';
import { ParseBigIntPipe } from '../../common/ids';
import { ApplicationsService } from './applications.service';

class ApplyDto {
  @IsOptional() @IsString() @MaxLength(5000) coverLetter?: string;
}

class InterviewDto {
  @Type(() => Date) @IsDate() scheduledAt: Date;
  @IsOptional() @IsInt() @Min(15) @Max(480) durationMinutes?: number;
  @IsEnum(InterviewMode) mode: InterviewMode;
  @IsOptional() @IsString() @MaxLength(255) location?: string;
  @IsOptional() @IsString() @MaxLength(2000) notes?: string;
}

class StatusDto {
  @IsEnum(ApplicationStatus) status: ApplicationStatus;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsString() @MaxLength(500) rejectionReason?: string;
  @IsOptional() @IsString() @MaxLength(5000) internalNotes?: string;
  @IsOptional() @ValidateNested() @Type(() => InterviewDto) interview?: InterviewDto;
}

class InterviewResponseDto {
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

class ConfirmHiredDto {
  @Type(() => Date) @IsDate() startDate: Date;
}

@Controller('alumni')
@Roles('alumni')
@UseGuards(TracerCompletedGuard)
export class AlumniApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post('jobs/:id/apply')
  apply(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ApplyDto) {
    return this.applications.apply(user.id, id, dto.coverLetter);
  }

  @Get('applications')
  list(@CurrentUser() user: AuthUser) {
    return this.applications.listForAlumni(user.id);
  }

  @Post('applications/:id/reactivate')
  reactivate(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ApplyDto) {
    return this.applications.reactivate(user.id, id, { coverLetter: dto.coverLetter });
  }

  @Post('applications/:id/withdraw')
  withdraw(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.applications.withdraw(user.id, id);
  }

  @Post('applications/:id/confirm-hired')
  confirmHired(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: ConfirmHiredDto) {
    return this.applications.confirmHired(user.id, id, dto.startDate);
  }

  @Post('interviews/:id/confirm')
  confirm(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: InterviewResponseDto) {
    return this.applications.respondInterview(user.id, id, 'confirm', dto.note);
  }

  @Post('interviews/:id/reschedule')
  reschedule(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: InterviewResponseDto) {
    return this.applications.respondInterview(user.id, id, 'reschedule', dto.note);
  }

  /** Tidak melanjutkan wawancara; alasan wajib dan diteruskan ke perusahaan. */
  @Post('interviews/:id/decline')
  decline(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint, @Body() dto: InterviewResponseDto) {
    return this.applications.respondInterview(user.id, id, 'decline', dto.note);
  }
}

@Controller('employer')
@Roles('employer')
@UseGuards(CompanyApprovedGuard)
export class EmployerApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get('jobs/:id/applications')
  forJob(@CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.applications.listForJob(companyId, id);
  }

  @Get('applications/:id')
  detail(@CompanyId() companyId: bigint, @CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    return this.applications.detailForEmployer(companyId, user.id, id);
  }

  @Post('applications/:id/status')
  status(
    @CompanyId() companyId: bigint,
    @CurrentUser() user: AuthUser,
    @Param('id', ParseBigIntPipe) id: bigint,
    @Body() dto: StatusDto,
  ) {
    return this.applications.changeByEmployer(companyId, user.id, id, dto);
  }
}
