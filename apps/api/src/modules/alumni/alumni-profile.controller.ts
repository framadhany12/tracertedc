import { Body, Controller, Get, Post, Put } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform } from 'class-transformer';
import { IsArray, IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from './alumni.service';

class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(200) headline?: string;
  @IsOptional() @IsString() @MaxLength(5000) summary?: string;
  @IsOptional() @IsString() @MaxLength(100) province?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsBoolean() openToWork?: boolean;
  @IsOptional() @IsBoolean() talentVisible?: boolean;
  @IsOptional() @IsArray() @Transform(({ value }) => (Array.isArray(value) ? value.map((v: string) => BigInt(v)) : value))
  skillIds?: bigint[];
}

class NewSkillDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  @IsString()
  @MinLength(2, { message: 'Nama keahlian minimal 2 huruf.' })
  @MaxLength(60, { message: 'Nama keahlian maksimal 60 huruf.' })
  @Matches(/^[\p{L}\p{N}][\p{L}\p{N} .,+#&/()-]*$/u, { message: 'Nama keahlian hanya boleh huruf, angka, spasi, dan tanda . , + # & / ( ) -' })
  name: string;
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
  async addSkill(@Body() dto: NewSkillDto) {
    const existing = await this.prisma.skill.findFirst({ where: { name: dto.name } });
    if (existing) return existing;
    return this.prisma.skill.create({ data: { name: dto.name } });
  }

  @Get('skills/options')
  skillOptions() {
    return this.prisma.skill.findMany({ orderBy: { name: 'asc' } });
  }
}
