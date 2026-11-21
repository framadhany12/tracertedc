export interface StageColumn<S extends string> {
  status: S;
  total: number;
  jobs: { id: string; title: string; count: number }[];
}

/** Satu kolom per tahap (urutan `stages`), berisi lowongan yang punya pelamar di tahap itu. */
export function buildStageBoard<S extends string>(
  jobs: { id: string; title: string; applicationCounts: Partial<Record<S, number>> }[],
  stages: readonly S[],
): StageColumn<S>[] {
  return stages.map((status) => {
    const rows = jobs
      .map((j) => ({ id: j.id, title: j.title, count: j.applicationCounts[status] ?? 0 }))
      .filter((j) => j.count > 0)
      .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
    return { status, total: rows.reduce((t, j) => t + j.count, 0), jobs: rows };
  });
}
