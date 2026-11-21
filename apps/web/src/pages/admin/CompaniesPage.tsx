import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompanyStatus } from '@tracer/shared';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CompanyBadge } from '../../components/status';
import { Button, cx, EmptyState, ErrorState, Field, Loading, Meta, Modal, Mono, Notice, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap, Textarea } from '../../components/ui';
import { get, openSigned, post } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { companyStatusLabel } from '../../lib/labels';
import type { AdminCompany } from '../../lib/types';

type Filter = CompanyStatus | 'semua';
const FILTERS: Filter[] = ['pending', 'approved', 'rejected', 'suspended', 'semua'];
type Action = 'approve' | 'reject' | 'suspend' | 'restore';
const ACTION_LABEL: Record<Action, string> = { approve: 'Setujui perusahaan', reject: 'Tolak pengajuan', suspend: 'Suspend perusahaan', restore: 'Cabut suspend' };
const memberRole: Record<string, string> = { owner: 'Pemilik akun', recruiter: 'Rekruter' };

export function CompaniesPage() {
  const query = useQuery({ queryKey: ['admin-companies'], queryFn: () => get<AdminCompany[]>('/admin/companies') });
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q');
  const [filter, setFilter] = useState<Filter>(urlQuery ? 'semua' : 'pending');
  const [q, setQ] = useState(urlQuery ?? '');
  const [openId, setOpenId] = useState<string | null>(null);
  // Pencarian topbar membuka halaman ini dengan ?q=; perusahaan yang dicari bisa berstatus apa saja.
  useEffect(() => {
    if (!urlQuery) return;
    setQ(urlQuery);
    setFilter('semua');
  }, [urlQuery]);

  const all = query.data ?? [];
  const count = (f: Filter) => (f === 'semua' ? all.length : all.filter((c) => c.status === f).length);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return all.filter(
      (c) => (filter === 'semua' || c.status === filter) && (!needle || [c.name, c.nib, c.city, c.industry].filter(Boolean).join(' ').toLowerCase().includes(needle)),
    );
  }, [all, filter, q]);
  const open = all.find((c) => c.id === openId) ?? null;

  return (
    <>
      <PageHeader eyebrow="Mitra" title="Verifikasi perusahaan">
        Perusahaan baru bisa memasang lowongan setelah disetujui. Penolakan dan suspend wajib disertai alasan yang terlihat oleh perusahaan.
      </PageHeader>

      <div className="mb-3 flex flex-col gap-3 rounded-xl border border-hairline bg-panel p-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Filter status" className="flex gap-1 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cx('inline-flex min-h-11 shrink-0 items-center gap-2 px-3 text-body-sm transition-colors lg:min-h-9', pillClass(filter === f))}
            >
              {f === 'semua' ? 'Semua' : companyStatusLabel[f]}
              <span className={cx('rounded-full px-1.5 text-caption tabular-nums', pillCountClass(filter === f))}>{count(f)}</span>
            </button>
          ))}
        </div>
        <div className="lg:w-80">
          <label htmlFor="cari-perusahaan" className="sr-only">Cari perusahaan</label>
          <SearchInput id="cari-perusahaan" placeholder="Cari nama, NIB, atau kota" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {query.isPending ? (
        <Loading what="perusahaan" />
      ) : query.isError ? (
        <ErrorState error={query.error} retry={() => query.refetch()} />
      ) : !rows.length ? (
        <EmptyState title={q ? `Tidak ada perusahaan yang cocok dengan "${q}"` : filter === 'pending' ? 'Tidak ada pengajuan yang menunggu' : 'Tidak ada perusahaan di status ini'}>
          {filter === 'pending' && !q ? 'Anda mendapat notifikasi saat perusahaan mengajukan verifikasi.' : undefined}
        </EmptyState>
      ) : (
        <TableWrap>
          <table className="data-table min-w-[1000px]">
            <thead>
              <tr>
                <th>Perusahaan</th>
                <th>NIB</th>
                <th>Lokasi</th>
                <th>Penanggung jawab</th>
                <th className="text-right">Dokumen</th>
                <th className="text-right">Lowongan</th>
                <th>Status</th>
                <th>Diperbarui</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const owner = c.members[0]?.user;
                return (
                  <tr key={c.id}>
                    <th scope="row" className="font-normal">
                      <span className="block font-medium text-ink">{c.name}</span>
                      <span className="block text-caption text-steel">{c.industry ?? 'Bidang belum diisi'}</span>
                    </th>
                    <td>{c.nib ? <Mono>{c.nib}</Mono> : <span className="text-steel">—</span>}</td>
                    <td className="text-charcoal">{[c.city, c.province].filter(Boolean).join(', ') || '—'}</td>
                    <td>
                      {owner ? (
                        <>
                          <span className="block text-ink">{owner.name}</span>
                          <span className="block text-caption text-steel">{owner.email}</span>
                        </>
                      ) : '—'}
                    </td>
                    <td className={cx('text-right tabular-nums', !c.documents.length && 'font-medium text-error')}>{c.documents.length}</td>
                    <td className="text-right tabular-nums">{c._count.jobPostings}</td>
                    <td><CompanyBadge status={c.status} /></td>
                    <td className="whitespace-nowrap text-steel">{formatDate(c.updatedAt)}</td>
                    <td className="text-right">
                      <Button variant={c.status === 'pending' ? 'primary' : 'secondary'} onClick={() => setOpenId(c.id)}>
                        {c.status === 'pending' ? 'Tinjau' : 'Lihat detail'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableWrap>
      )}

      <CompanyDetail company={open} onClose={() => setOpenId(null)} />
    </>
  );
}

/** Seluruh data perusahaan + aksi verifikasi dalam satu modal. */
function CompanyDetail({ company: c, onClose }: { company: AdminCompany | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const act = useMutation({
    mutationFn: (action: Action) => post(`/admin/companies/${c!.id}/${action}`, { reason: reason || undefined }),
    onSuccess: () => {
      setPending(null);
      setReason('');
      queryClient.invalidateQueries({ queryKey: ['admin-companies'] });
    },
  });
  const close = () => {
    setPending(null);
    setReason('');
    act.reset();
    onClose();
  };
  const needsReason = pending === 'reject' || pending === 'suspend';
  const actions: Action[] = !c ? [] : c.status === 'pending' ? ['approve', 'reject'] : c.status === 'approved' ? ['suspend'] : c.status === 'suspended' ? ['restore'] : [];

  return (
    <Modal
      open={!!c}
      onClose={close}
      size="lg"
      title={c?.name ?? 'Perusahaan'}
      description={c && <span className="inline-flex flex-wrap items-center gap-2"><CompanyBadge status={c.status} /> {c.industry ?? 'Bidang belum diisi'} · terdaftar {formatDate(c.createdAt)}</span>}
      footer={
        c &&
        actions.length > 0 &&
        (pending ? (
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>Batal</Button>
            <Button variant={needsReason ? 'danger' : 'primary'} busy={act.isPending} disabled={needsReason && !reason.trim()} onClick={() => act.mutate(pending)}>
              {ACTION_LABEL[pending]}
            </Button>
          </>
        ) : (
          actions.map((a) => (
            <Button key={a} variant={a === 'reject' || a === 'suspend' ? 'danger' : 'primary'} onClick={() => setPending(a)}>
              {{ approve: 'Setujui', reject: 'Tolak', suspend: 'Suspend', restore: 'Cabut suspend' }[a]}
            </Button>
          ))
        ))
      }
    >
      {c && (
        <div className="flex flex-col gap-6">
          {pending && (
            <div className="rounded-lg border border-hairline bg-surface-soft p-4">
              {needsReason ? (
                <Field label={pending === 'reject' ? 'Alasan penolakan' : 'Alasan suspend'} hint="Dikirim ke perusahaan." required>
                  {(p) => <Textarea {...p} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} />}
                </Field>
              ) : (
                <p className="text-body-sm text-charcoal">
                  {pending === 'approve' ? `Setujui ${c.name}? Perusahaan langsung bisa memasang lowongan.` : `Cabut suspend ${c.name}? Lowongan yang ditutup tidak dibuka otomatis.`}
                </p>
              )}
              {pending === 'suspend' && <p className="mt-2 text-body-sm text-charcoal">Semua lowongan yang tayang akan ditutup dan pelamar aktif diberi tahu.</p>}
              {act.error && <div className="mt-3"><Notice tone="error">{(act.error as Error).message}</Notice></div>}
            </div>
          )}

          {c.status === 'rejected' && c.rejectionReason && <Notice tone="warn" title="Alasan penolakan terakhir">{c.rejectionReason}</Notice>}

          <section>
            <h3 className="eyebrow mb-3">Profil perusahaan</h3>
            <Meta
              items={[
                ['NIB', c.nib ? <Mono key="nib">{c.nib}</Mono> : ''],
                ['NPWP', c.npwp],
                ['Alamat', c.address],
                ['Kota / provinsi', [c.city, c.province].filter(Boolean).join(', ')],
                ['Situs web', c.website ? <a key="web" href={c.website} target="_blank" rel="noreferrer noopener" className="text-brand-strong underline underline-offset-4">{c.website}</a> : ''],
                ['Lowongan dibuat', String(c._count.jobPostings)],
                ['Diverifikasi', c.verifiedAt ? formatDateTime(c.verifiedAt) : ''],
                ['Terakhir diperbarui', formatDateTime(c.updatedAt)],
              ]}
            />
            {c.description && <p className="mt-4 whitespace-pre-line text-body-sm text-charcoal">{c.description}</p>}
          </section>

          <section>
            <h3 className="eyebrow mb-3">Dokumen legalitas</h3>
            {c.documents.length ? (
              <div className="flex flex-wrap gap-2">
                {c.documents.map((d) => (
                  <Button key={d.id} variant="secondary" onClick={() => openSigned(`/admin/companies/${c.id}/documents/${d.id}/url`)}>
                    {d.type.toUpperCase()} · {formatDate(d.createdAt)}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="text-body-sm text-error">Belum ada dokumen. Pengajuan tanpa NIB atau akta sebaiknya ditolak.</p>
            )}
            <p className="mt-2 text-caption text-steel">Cocokkan NIB dengan data OSS sebelum menyetujui.</p>
          </section>

          <section>
            <h3 className="eyebrow mb-3">Anggota akun</h3>
            <TableWrap>
              <table className="data-table">
                <thead><tr><th>Nama</th><th>Peran</th><th>Email</th><th>Telepon</th></tr></thead>
                <tbody>
                  {c.members.map((m, i) => (
                    <tr key={i}>
                      <th scope="row" className="font-medium text-ink">{m.user.name}</th>
                      <td>{memberRole[m.role] ?? m.role}</td>
                      <td>{m.user.email ?? '—'}</td>
                      <td>{m.user.phone ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </section>

          <section>
            <h3 className="eyebrow mb-3">Riwayat verifikasi</h3>
            {c.verificationLogs.length ? (
              <ol className="flex flex-col gap-3 border-l-2 border-hairline pl-4">
                {c.verificationLogs.map((l) => (
                  <li key={l.id} className="text-body-sm">
                    <p className="text-ink">
                      {l.fromStatus ? `${companyStatusLabel[l.fromStatus as CompanyStatus] ?? l.fromStatus} → ` : ''}
                      <span className="font-medium">{companyStatusLabel[l.toStatus] ?? l.toStatus}</span>
                    </p>
                    <p className="text-caption text-steel">{formatDateTime(l.createdAt)} · {l.actor?.name ?? 'Perusahaan'}</p>
                    {l.reason && <p className="mt-1 text-charcoal">“{l.reason}”</p>}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-body-sm text-steel">Belum ada perubahan status.</p>
            )}
          </section>
        </div>
      )}
    </Modal>
  );
}
