import { Controller, Get, Module, Query } from '@nestjs/common';
import { skillOptions } from '../../common/skills';
import { PrismaService } from '../../prisma/prisma.service';

// Data referensi untuk isian form (prodi target loker, skill, rentang gaji).
@Controller('master')
export class MasterController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('study-programs')
  studyPrograms() {
    return this.prisma.studyProgram.findMany({
      where: { isActive: true, deletedAt: null },
      select: { id: true, name: true, level: true, departmentId: true },
      orderBy: { name: 'asc' },
    });
  }

  @Get('skills')
  skills() {
    return skillOptions(this.prisma);
  }

  /** Master wilayah Kemdiktisaintek untuk isian F5A0–F5A2 dan pilihan provinsi UMP. */
  @Get('regions/countries')
  countries() {
    return this.prisma.regionCountry.findMany({ orderBy: [{ name: 'asc' }] });
  }

  @Get('regions/provinces')
  provinces(@Query('country') country?: string) {
    return this.prisma.regionProvince.findMany({ where: country ? { countryCode: country } : {}, orderBy: { name: 'asc' } });
  }

  @Get('regions/regencies')
  regencies(@Query('province') province?: string) {
    return this.prisma.regionRegency.findMany({ where: province ? { provinceCode: province } : {}, orderBy: { name: 'asc' } });
  }

  @Get('salary-ranges')
  salaryRanges() {
    return this.prisma.salaryRange.findMany({ orderBy: { sortOrder: 'asc' } });
  }
}

@Module({ controllers: [MasterController] })
export class MasterModule {}
