import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { PartialType } from '@nestjs/mapped-types';
import { EmploymentType, WorkMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { CompanyId } from '../../common/decorators/company-id';
import { CompanyApprovedGuard } from '../../common/guards/company-approved.guard';
import { TracerCompletedGuard } from '../../common/guards/tracer-completed.guard';
import { ParseBigIntPipe } from '../../common/ids';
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
