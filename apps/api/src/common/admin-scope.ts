import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './decorators';

/** null = tanpa batas (super admin / scope universitas). */
export async function scopedStudyProgramIds(prisma: PrismaService, user: AuthUser): Promise<bigint[] | null> {
  if (user.role === 'super_admin') return null;
  const scopes = await prisma.adminScope.findMany({ where: { userId: user.id } });
  if (scopes.some((s) => s.scopeLevel === 'universitas')) return null;

  // Cakupan "prodi" = jurusan. TEDC tidak memakai fakultas.
  return [...new Set(scopes.filter((s) => s.scopeLevel === 'prodi' && s.studyProgramId).map((s) => s.studyProgramId!))];
}

export function studyProgramWhere(ids: bigint[] | null): Prisma.BigIntFilter | undefined {
  return ids === null ? undefined : { in: ids };
}

export async function isUniversityScope(prisma: PrismaService, user: AuthUser): Promise<boolean> {
  return (await scopedStudyProgramIds(prisma, user)) === null;
}
