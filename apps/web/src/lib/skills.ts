/** Sama dengan normalisasi di server: spasi dirapikan, huruf besar semua. */
export const normalizeSkillName = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleUpperCase('id-ID');

interface SkillLike {
  id: string;
  name: string;
  /** Prodi tempat keahlian dipakai (alumni prodi tsb. atau loker yang menargetkannya). */
  studyProgramIds?: string[];
}

interface ProgramLike {
  id: string;
  departmentId?: string | null;
}

/**
 * Prodi yang dianggap "sejurusan" dengan prodi konteks: semua prodi di jurusan yang sama,
 * ditambah prodi konteks itu sendiri (untuk prodi lama yang belum punya jurusan).
 * null = tidak ada konteks prodi, jadi tidak perlu disaring.
 */
export function relatedProgramIds(programs: readonly ProgramLike[], contextIds: readonly string[]): Set<string> | null {
  if (!contextIds.length) return null;
  const byId = new Map(programs.map((p) => [p.id, p]));
  const departments = new Set(contextIds.map((id) => byId.get(id)?.departmentId).filter((d): d is string => !!d));
  return new Set([...contextIds, ...programs.filter((p) => p.departmentId && departments.has(p.departmentId)).map((p) => p.id)]);
}

/**
 * Keahlian yang ditampilkan sebagai saran.
 * - Tanpa kata kunci: hanya keahlian yang dipakai di jurusan konteks (semua bila tidak ada konteks).
 * - Dengan kata kunci: cari di SEMUA keahlian, karena keahlian umum / lintas jurusan tetap boleh dipilih.
 *   Keahlian sejurusan diurutkan lebih dulu.
 */
export function suggestSkills<T extends SkillLike>(skills: readonly T[], related: Set<string> | null, query: string): T[] {
  const needle = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const isRelated = (s: T) => !related || (s.studyProgramIds ?? []).some((id) => related.has(id));
  if (!needle) return skills.filter(isRelated);
  const hits = skills.filter((s) => s.name.toLowerCase().includes(needle));
  return [...hits.filter(isRelated), ...hits.filter((s) => !isRelated(s))];
}
