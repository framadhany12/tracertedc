import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ActivityType, EmploymentType, FieldRelevance } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsDate, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { ParseBigIntPipe } from '../../common/ids';
import { AlumniService } from '../alumni/alumni.service';
import { CareerService } from './career.service';

const toBigInt = ({ value }: { value: unknown }) => (value === null || value === undefined || value === '' ? null : BigInt(value as string));

class CreateCareerDto {
  @IsEnum(ActivityType) activityType: ActivityType;
  @IsOptional() @IsEnum(EmploymentType) employmentType?: EmploymentType;
  @IsOptional() @IsString() @MaxLength(200) organizationName?: string;
  @IsOptional() @IsString() @MaxLength(150) position?: string;
  @IsOptional() @Transform(toBigInt) salaryRangeId?: bigint | null;
  @IsOptional() @Transform(toBigInt) salaryAmount?: bigint | null;
  @IsOptional() @IsEnum(FieldRelevance) fieldRelevance?: FieldRelevance;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @Type(() => Date) @IsDate() startDate: Date;
  @IsOptional() @Type(() => Date) @IsDate() endDate?: Date;
}

@Controller('alumni/career-entries')
@Roles('alumni')
export class CareerController {
  constructor(
    private readonly career: CareerService,
    private readonly alumni: AlumniService,
  ) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    const alumni = await this.alumni.forUser(user.id);
    return this.career.list(alumni.id);
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateCareerDto) {
    const alumni = await this.alumni.forUser(user.id);
    return this.career.addEntry(alumni.id, { ...dto, source: 'manual' });
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const alumni = await this.alumni.forUser(user.id);
    await this.career.softDelete(alumni.id, id);
  }
}
