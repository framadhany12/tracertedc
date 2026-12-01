import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { PrismaService } from '../prisma/prisma.service';

/** Nama keahlian selalu disimpan UPPERCASE dengan spasi dirapikan: "Data  analyst " → "DATA ANALYST". */
export const normalizeSkillName = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleUpperCase('id-ID');

/** Nama keahlian baru dari alumni/perusahaan. */
export class NewSkillDto {
  @Transform(({ value }) => (typeof value === 'string' ? normalizeSkillName(value) : value))
  @IsString()
  @MinLength(2, { message: 'Nama keahlian minimal 2 huruf.' })
  @MaxLength(60, { message: 'Nama keahlian maksimal 60 huruf.' })
  @Matches(/^[\p{L}\p{N}][\p{L}\p{N} .,+#&/()-]*$/u, { message: 'Nama keahlian hanya boleh huruf, angka, spasi, dan tanda . , + # & / ( ) -' })
  name: string;
}

/**
 * Pakai keahlian yang sudah ada bila namanya sama (kolasi MySQL tidak membedakan huruf besar/kecil),
 * kalau belum ada baru dibuat. Satu master keahlian dipakai bersama loker, profil alumni, dan pencarian talenta,
 * jadi keahlian yang diisi perusahaan langsung bisa dicocokkan dengan alumni.
 */
export async function findOrCreateSkill(prisma: PrismaService, rawName: string) {
  const name = normalizeSkillName(rawName);
  const existing = await prisma.skill.findFirst({ where: { name } });
  if (existing) return existing;
  try {
    return await prisma.skill.create({ data: { name } });
  } catch (e) {
    // Dua pengguna menambah nama yang sama bersamaan: ambil baris yang menang.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return prisma.skill.findFirstOrThrow({ where: { name } });
    }
    throw e;
  }
}

/**
 * Master keahlian beserta prodi tempat keahlian itu dipakai: dimiliki alumni prodi tsb. atau diminta loker
 * yang menargetkan prodi tsb. Klien memakainya untuk menampilkan keahlian sejurusan lebih dulu,
 * sementara pencarian tetap menjangkau semua keahlian (lintas jurusan / umum).
 */
export async function skillOptions(prisma: PrismaService) {
  const [skills, links] = await Promise.all([
    prisma.skill.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.$queryRaw<{ skill_id: bigint; study_program_id: bigint }[]>`
      SELECT s.skill_id, a.study_program_id
        FROM alumni_skills s JOIN alumni a ON a.id = s.alumni_id
       WHERE a.deleted_at IS NULL
      UNION
      SELECT js.skill_id, jp.study_program_id
        FROM job_posting_skills js JOIN job_posting_study_programs jp ON jp.job_posting_id = js.job_posting_id`,
  ]);
  const programsBySkill = new Map<string, string[]>();
  for (const l of links) {
    const key = l.skill_id.toString();
    programsBySkill.set(key, [...(programsBySkill.get(key) ?? []), l.study_program_id.toString()]);
  }
  return skills.map((s) => ({ ...s, studyProgramIds: programsBySkill.get(s.id.toString()) ?? [] }));
}
