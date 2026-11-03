import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException, forbidden } from '../../common/app-exception';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AlumniService {
  constructor(private readonly prisma: PrismaService) {}

  async forUser(userId: bigint) {
    const alumni = await this.prisma.alumni.findFirst({ where: { userId, deletedAt: null } });
    if (!alumni) throw forbidden('Akun ini tidak terhubung ke data alumni.');
    return alumni;
  }

  async profile(userId: bigint) {
    const alumni = await this.forUser(userId);
    return this.prisma.alumni.findUniqueOrThrow({
      where: { id: alumni.id },
      include: {
        studyProgram: true,
        skills: { include: { skill: true } },
        documents: { where: { deletedAt: null } },
      },
    });
  }

  async updateProfile(
    userId: bigint,
    input: { headline?: string; summary?: string; province?: string; city?: string; openToWork?: boolean; talentVisible?: boolean; skillIds?: bigint[] },
  ) {
    const alumni = await this.forUser(userId);
    const { skillIds, ...fields } = input;
    await this.prisma.$transaction(async (tx) => {
      if (skillIds) {
        await tx.alumniSkill.deleteMany({ where: { alumniId: alumni.id } });
        if (skillIds.length) {
          await tx.alumniSkill.createMany({ data: skillIds.map((skillId) => ({ alumniId: alumni.id, skillId })) });
        }
      }
      await tx.alumni.update({ where: { id: alumni.id }, data: fields });
    });
    await this.refreshCompleteness(alumni.id);
    return this.profile(userId);
  }

  async refreshCompleteness(alumniId: bigint) {
    const [a, skills, cv] = await Promise.all([
      this.prisma.alumni.findUniqueOrThrow({ where: { id: alumniId } }),
      this.prisma.alumniSkill.count({ where: { alumniId } }),
      this.prisma.alumniDocument.count({ where: { alumniId, type: 'cv', deletedAt: null } }),
    ]);
    const checks = [!!a.headline, !!a.summary, !!a.province, !!a.email, skills > 0, cv > 0];
    await this.prisma.alumni.update({
      where: { id: alumniId },
      data: { profileCompleteness: Math.round((checks.filter(Boolean).length / checks.length) * 100) },
    });
  }

  /** Syarat minimum melamar (F1): CV terunggah, atau ringkasan + 1 skill. */
  async assertCanApply(alumniId: bigint) {
    const [alumni, skills, cv] = await Promise.all([
      this.prisma.alumni.findUniqueOrThrow({ where: { id: alumniId }, select: { summary: true } }),
      this.prisma.alumniSkill.count({ where: { alumniId } }),
      this.prisma.alumniDocument.findFirst({ where: { alumniId, type: 'cv', deletedAt: null }, orderBy: { isPrimary: 'desc' } }),
    ]);
    if (cv) return cv;
    if (alumni.summary?.trim() && skills > 0) return null;
    throw new AppException(
      'PROFILE_INCOMPLETE',
      'Lengkapi profil dulu: isi ringkasan dan minimal satu keahlian, atau unggah CV.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}
