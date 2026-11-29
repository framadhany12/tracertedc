import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { IconButton, IconLink, RowActions } from '../../components/IconButton';
import { JobBadge } from '../../components/status';
import { ButtonLink, EmptyState, ErrorState, Loading, Notice, PageHeader, SearchInput, TableWrap } from '../../components/ui';
import { get, post } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { employmentTypeLabel } from '../../lib/labels';
import type { AdminJobRow } from '../../lib/types';

/** Super admin: semua loker dari semua perusahaan, plus pasang loker atas nama perusahaan terverifikasi. */
export function JobsAdminPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['admin-jobs'], queryFn: () => get<AdminJobRow[]>('/admin/jobs') });
  const [q, setQ] = useState('');
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'publish' | 'close' }) => post(`/admin/jobs/${id}/${action}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-jobs'] }),
  });

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (query.data ?? []).filter((j) => !needle || `${j.title} ${j.company.name}`.toLowerCase().includes(needle));
  }, [query.data, q]);

  return (
    <>
      <PageHeader eyebrow="Sistem" title="Loker & rekrutmen" actions={<ButtonLink to="/super/loker/baru">Pasang loker</ButtonLink>}>
        Lowongan yang tayang muncul di halaman publik Loker & Rekrutmen. Anda bisa memasang loker atas nama perusahaan terverifikasi; pelamarnya tetap dikelola akun perusahaan.
      </PageHeader>

      <div className="mb-3 max-w-sm">
        <label htmlFor="cari-loker-admin" className="sr-only">Cari lowongan</label>
        <SearchInput id="cari-loker-admin" placeholder="Cari posisi atau perusahaan" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {act.error && <div className="mb-3"><Notice tone="error">{(act.error as Error).message}</Notice></div>}

      {query.isPending ? (
        <Loading what="lowongan" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={q ? `Tidak ada lowongan yang cocok dengan "${q}"` : 'Belum ada lowongan'} />
      ) : (
        <TableWrap>
          <table className="data-table min-w-[900px]">
            <thead>
              <tr>
                <th>Posisi</th>
                <th>Perusahaan</th>
                <th>Batas lamaran</th>
                <th className="text-right">Pelamar</th>
                <th>Status</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((j) => (
                <tr key={j.id}>
                  <th scope="row" className="font-normal">
                    <span className="block font-medium text-ink">{j.title}</span>
                    <span className="block text-caption text-steel">{employmentTypeLabel[j.employmentType] ?? j.employmentType}</span>
                  </th>
                  <td>{j.company.name}</td>
                  <td className="whitespace-nowrap">{formatDate(j.deadline)}</td>
                  <td className="text-right tabular-nums">{j._count.applications}</td>
                  <td><JobBadge status={j.status} /></td>
                  <td className="text-right">
                    <RowActions>
                      <IconLink to={`/super/loker/${j.id}/ubah`} icon="pencil" label="Ubah lowongan" />
                      {j.status === 'published' ? (
                        <IconButton icon="stop" label="Tutup lowongan" tone="danger" busy={act.isPending && act.variables?.id === j.id} onClick={() => act.mutate({ id: j.id, action: 'close' })} />
                      ) : (
                        j.company.status === 'approved' && j.closedReason !== 'company_suspended' && (
                          <IconButton
                            icon={j.status === 'pending' ? 'check' : 'send'}
                            label={j.status === 'pending' ? 'Setujui & tayangkan' : 'Tayangkan'}
                            tone="primary"
                            busy={act.isPending && act.variables?.id === j.id}
                            onClick={() => act.mutate({ id: j.id, action: 'publish' })}
                          />
                        )
                      )}
                    </RowActions>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableWrap>
      )}
    </>
  );
}
