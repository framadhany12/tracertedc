import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from './decorators';

/**
 * Prodi yang boleh diakses admin. null = tanpa batas (super admin / cakupan universitas).
 * Cakupan "jurusan" diturunkan ke semua prodi di bawah jurusan itu saat dicek, jadi prodi yang
 * belakangan dipindah ke/dari jurusan langsung ikut berubah tanpa mengubah cakupan admin.
 * Cakupan "prodi" (satu prodi) tetap didukung.
 */
export async function scopedStudyProgramIds(prisma: PrismaService, user: AuthUser): Promise<bigint[] | null> {
  if (user.role === 'super_admin') return null;
  const scopes = await prisma.adminScope.findMany({ where: { userId: user.id } });
  if (scopes.some((s) => s.scopeLevel === 'universitas')) return null;

  const direct = scopes.filter((s) => s.scopeLevel === 'prodi' && s.studyProgramId).map((s) => s.studyProgramId!);
  const departmentIds = scopes.filter((s) => s.scopeLevel === 'jurusan' && s.departmentId).map((s) => s.departmentId!);
  const viaDepartment = departmentIds.length
    ? (await prisma.studyProgram.findMany({ where: { departmentId: { in: departmentIds }, deletedAt: null }, select: { id: true } })).map((p) => p.id)
    : [];
  const ids = new Map([...direct, ...viaDepartment].map((id) => [id.toString(), id]));
  return [...ids.values()];
}

export function studyProgramWhere(ids: bigint[] | null): Prisma.BigIntFilter | undefined {
  return ids === null ? undefined : { in: ids };
}

export async function isUniversityScope(prisma: PrismaService, user: AuthUser): Promise<boolean> {
  return (await scopedStudyProgramIds(prisma, user)) === null;
}
