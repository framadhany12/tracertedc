import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { PrismaService } from '../prisma/prisma.service';

/** Nama keahlian baru dari alumni/perusahaan; spasi dirapikan agar "Data  Analyst " = "Data Analyst". */
export class NewSkillDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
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
export async function findOrCreateSkill(prisma: PrismaService, name: string) {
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
