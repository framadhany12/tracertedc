import { useQueries } from '@tanstack/react-query';
import type { MeResponse } from '@tracer/shared';
import { useEffect, useMemo, useState } from 'react';
import { get } from '../../lib/api';
import { capPerGroup, filterByText, isSettled, matchPages, searchUrl, shouldSearch, sourcesFor, type SearchGroup, type SearchHit, type SearchSource } from '../../lib/globalSearch';
import type { AdminCompany, AlumniJob, EmployerJob } from '../../lib/types';
import { navFor } from '../nav';

const SOURCE_GROUP: Record<SearchSource, SearchGroup> = {
  jobs: 'Lowongan',
  employerJobs: 'Lowongan',
  alumni: 'Alumni',
  companies: 'Perusahaan',
};

export interface SearchSection {
  source: SearchSource;
  group: SearchGroup;
  status: 'loading' | 'error' | 'ready';
  hits: SearchHit[];
  retry: () => void;
}

const PAGES_WHEN_EMPTY = 8;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

type AlumniSearchRes = { items: { id: string; nim: string; name: string; studyProgram: { name: string; level: string } }[] };

interface SourceQuery {
  queryKey: readonly unknown[];
  queryFn: () => Promise<unknown>;
  select: (data: unknown) => SearchHit[];
  enabled: boolean;
  staleTime: number;
}

/** `q` sudah ditunda 250 ms; permintaan data baru berangkat setelah itu. */
function queryFor(source: SearchSource, q: string, enabled: boolean): SourceQuery {
  const staleTime = 30_000;
  switch (source) {
    case 'jobs':
      return {
        queryKey: ['global-search', source, q],
        queryFn: () => get<AlumniJob[]>(searchUrl('jobs', q)),
        select: (d) => (d as AlumniJob[]).map((j) => ({ key: `job:${j.id}`, group: 'Lowongan', title: j.title, subtitle: j.company.name, to: `/lowongan/${j.id}` })),
        enabled,
        staleTime,
      };
    case 'alumni':
      return {
        queryKey: ['global-search', source, q],
        queryFn: () => get<AlumniSearchRes>(searchUrl('alumni', q)),
        select: (d) =>
          (d as AlumniSearchRes).items.map((a) => ({ key: `alumni:${a.id}`, group: 'Alumni', title: a.name, subtitle: `${a.nim} · ${a.studyProgram.level} ${a.studyProgram.name}`, to: `/admin/alumni?q=${encodeURIComponent(a.nim)}` })),
        enabled,
        staleTime,
      };
    case 'employerJobs':
      // Daftar lowongan milik sendiri sudah dimuat RecruitmentPage; kunci sama, disaring di klien.
      return {
        queryKey: ['employer-jobs'],
        queryFn: () => get<EmployerJob[]>('/employer/jobs'),
        select: (d) => filterByText(d as EmployerJob[], q, (j) => [j.title]).map((j) => ({ key: `ejob:${j.id}`, group: 'Lowongan', title: j.title, to: `/rekrutmen/lowongan/${j.id}` })),
        enabled,
        staleTime,
      };
    case 'companies':
      return {
        queryKey: ['admin-companies'],
        queryFn: () => get<AdminCompany[]>('/admin/companies'),
        select: (d) =>
          filterByText(d as AdminCompany[], q, (c) => [c.name, c.industry, c.city]).map((c) => ({
            key: `company:${c.id}`,
            group: 'Perusahaan',
            title: c.name,
            subtitle: [c.industry, c.city].filter(Boolean).join(' · ') || undefined,
            to: `/admin/perusahaan?q=${encodeURIComponent(c.name)}`,
          })),
        enabled,
        staleTime,
      };
  }
}

export function useGlobalSearch(user: MeResponse, raw: string) {
  const query = useDebounced(raw, 250);
  const active = shouldSearch(raw) && shouldSearch(query);
  const sources = useMemo(() => sourcesFor(user), [user]);

  const pages = useMemo(() => {
    // Tautan luar (href) tidak bisa dibuka lewat router, jadi tidak ikut pencarian.
    const items = navFor(user).flatMap((g) => g.items.filter((i) => !i.href).map((i) => ({ to: i.to, label: i.label, locked: i.locked })));
    const hits = matchPages(items, raw).map((h) => ({ ...h, subtitle: items.find((i) => i.to === h.to)?.locked ? 'Terkunci' : undefined }));
    return capPerGroup(hits, raw.trim() ? undefined : PAGES_WHEN_EMPTY);
  }, [user, raw]);

  const results = useQueries({ queries: sources.map((s) => queryFor(s, query.trim(), active)) });

  const sections: SearchSection[] = active
    ? sources.map((source, i) => {
        const r = results[i] as { isError: boolean; isPending: boolean; data?: SearchHit[]; refetch: () => unknown };
        return {
          source,
          group: SOURCE_GROUP[source],
          status: r.isError ? 'error' : r.isPending ? 'loading' : 'ready',
          hits: capPerGroup(r.data ?? []),
          retry: () => void r.refetch(),
        };
      })
    : [];

  // Selama kata kunci tertunda belum menyusul, sumber data dianggap masih memuat: grupnya akan muncul di depan halaman.
  const statuses = active ? sections.map((s) => s.status) : shouldSearch(raw) ? sources.map(() => 'loading' as const) : [];
  const settled = isSettled(raw, query, statuses);

  return { active, pages, sections, settled };
}
