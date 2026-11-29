import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { findOrCreateSkill, NewSkillDto } from '../../common/skills';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from './alumni.service';

class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(200) headline?: string;
  @IsOptional() @IsString() @MaxLength(5000) summary?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(150) email?: string;
  @IsOptional() @IsString() @MaxLength(30) phone?: string;
  @IsOptional() @IsBoolean() openToWork?: boolean;
  @IsOptional() @IsBoolean() talentVisible?: boolean;
  @IsOptional() @IsArray() @Transform(({ value }) => (Array.isArray(value) ? value.map((v: string) => BigInt(v)) : value))
  skillIds?: bigint[];
}

@Controller('alumni')
@Roles('alumni')
export class AlumniProfileController {
  constructor(
    private readonly alumni: AlumniService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('profile')
  profile(@CurrentUser() user: AuthUser) {
    return this.alumni.profile(user.id);
  }

  @Put('profile')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.alumni.updateProfile(user.id, dto);
  }

  /** Alumni menambah keahlian yang belum ada di master. Nama yang sudah ada (tanpa beda huruf besar/kecil) dipakai ulang. */
  @Throttle({ default: { limit: 20, ttl: 3_600_000 } })
  @Post('skills')
  addSkill(@Body() dto: NewSkillDto) {
    return findOrCreateSkill(this.prisma, dto.name);
  }

  @Get('skills/options')
  skillOptions() {
    return this.prisma.skill.findMany({ orderBy: { name: 'asc' } });
  }
}
