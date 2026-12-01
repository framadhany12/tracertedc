import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CompanyStatus } from '@tracer/shared';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IconButton, RowActions } from '../../components/IconButton';
import { CompanyBadge } from '../../components/status';
import { CreateAccountSection, CreateCompanyModal, ResetMemberPassword } from './CompanyCreateForms';
import { Button, cx, EmptyState, ErrorState, Field, Loading, Meta, Modal, Notice, PageHeader, pillClass, pillCountClass, SearchInput, TableWrap, Textarea } from '../../components/ui';
import { get, openSigned, post } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { companyStatusLabel } from '../../lib/labels';
import type { AdminCompany } from '../../lib/types';

type Filter = CompanyStatus | 'semua';
// 'draft' = sudah mendaftar tetapi belum mengajukan verifikasi; admin bisa memverifikasinya manual.
const FILTERS: Filter[] = ['pending', 'draft', 'approved', 'rejected', 'suspended', 'semua'];
const missingLabel: Record<string, string> = {
  name: 'nama',
  industry: 'bidang industri',
  address: 'alamat',
  city: 'kota',
  province: 'provinsi',
  contactName: 'nama kontak',
  contactPhone: 'nomor kontak',
  studyPrograms: 'prodi yang dibutuhkan',
};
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
  const [creating, setCreating] = useState(false);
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
      (c) => (filter === 'semua' || c.status === filter) && (!needle || [c.name, c.contactName, c.city, c.industry, ...c.studyPrograms.map((p) => p.studyProgram.name)].filter(Boolean).join(' ').toLowerCase().includes(needle)),
    );
  }, [all, filter, q]);
  const open = all.find((c) => c.id === openId) ?? null;

  return (
    <>
      <PageHeader eyebrow="Mitra" title="Verifikasi perusahaan" actions={<Button onClick={() => setCreating(true)}>Tambah perusahaan</Button>}>
        Perusahaan baru bisa memasang lowongan setelah disetujui. Penolakan dan suspend wajib disertai alasan yang terlihat oleh perusahaan. Perusahaan yang Anda tambahkan sendiri langsung terverifikasi.
      </PageHeader>
      <CreateCompanyModal open={creating} onClose={() => setCreating(false)} />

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
          <SearchInput id="cari-perusahaan" placeholder="Cari nama, kontak, kota, atau prodi" value={q} onChange={(e) => setQ(e.target.value)} />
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
                <th>Lokasi</th>
                <th>Korespondensi</th>
                <th>Prodi dibutuhkan</th>
                <th className="text-right">Lowongan</th>
                <th>Status</th>
                <th>Diperbarui</th>
                <th className="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                return (
                  <tr key={c.id}>
                    <th scope="row" className="font-normal">
                      <span className="block font-medium text-ink">{c.name}</span>
                      <span className="block text-caption text-steel">{c.industry ?? 'Bidang belum diisi'}</span>
                    </th>
                    <td className="text-charcoal">{[c.city, c.province].filter(Boolean).join(', ') || '—'}</td>
                    <td>
                      {c.contactName ? (
                        <>
                          <span className="block text-ink">{c.contactName}</span>
                          <span className="block text-caption text-steel">{c.contactPhone ?? c.contactEmail}</span>
                        </>
                      ) : <span className="text-steel">—</span>}
                    </td>
                    <td className="max-w-[220px] text-charcoal">
                      {c.studyPrograms.length ? c.studyPrograms.map((p) => p.studyProgram.name).join(', ') : <span className="text-steel">—</span>}
                    </td>
                    <td className="text-right tabular-nums">{c._count.jobPostings}</td>
                    <td><CompanyBadge status={c.status} /></td>
                    <td className="whitespace-nowrap text-steel">{formatDate(c.updatedAt)}</td>
                    <td className="text-right">
                      <RowActions>
                        <IconButton
                          icon="eye"
                          label={c.status === 'pending' ? 'Tinjau pengajuan' : 'Lihat detail'}
                          tone={c.status === 'pending' ? 'primary' : 'neutral'}
                          onClick={() => setOpenId(c.id)}
                        />
                      </RowActions>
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
  const [resetting, setResetting] = useState<string | null>(null);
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
    setResetting(null);
    act.reset();
    onClose();
  };
  const needsReason = pending === 'reject' || pending === 'suspend';
  const actions: Action[] = !c
    ? []
    : c.status === 'pending'
      ? ['approve', 'reject']
      : c.status === 'draft' || c.status === 'rejected'
        ? ['approve']
        : c.status === 'approved'
          ? ['suspend']
          : c.status === 'suspended'
            ? ['restore']
            : [];
  // Verifikasi manual: perusahaan belum/gagal mengajukan sendiri, admin memverifikasi langsung.
  const manual = !!c && c.status !== 'pending';
  const owner = c?.members.find((m) => m.role === 'owner')?.user ?? c?.members[0]?.user;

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
              {pending === 'approve' && manual ? 'Verifikasi manual' : ACTION_LABEL[pending]}
            </Button>
          </>
        ) : (
          actions.map((a) => (
            <Button key={a} variant={a === 'reject' || a === 'suspend' ? 'danger' : 'primary'} onClick={() => setPending(a)}>
              {a === 'approve' && manual ? 'Verifikasi manual' : { approve: 'Setujui', reject: 'Tolak', suspend: 'Suspend', restore: 'Cabut suspend' }[a]}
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
              ) : pending === 'approve' && manual ? (
                <>
                  <p className="text-body-sm text-charcoal">
                    Verifikasi {c.name} secara manual? Perusahaan langsung bisa memasang lowongan dan mengusulkan seminar, tanpa menunggu pengajuan dari mereka. Tindakan ini tercatat di riwayat verifikasi dan log audit.
                  </p>
                  <div className="mt-3">
                    <Field label="Catatan (opsional)" hint="Mis. sudah dicek lewat telepon atau kunjungan. Ikut dikirim ke perusahaan.">
                      {(p) => <Textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={400} />}
                    </Field>
                  </div>
                </>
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

          {c.status === 'draft' && (
            <Notice tone="info" title="Sudah mendaftar, belum mengajukan verifikasi">
              {c.missingForSubmit.length
                ? `Profil belum lengkap: ${c.missingForSubmit.map((m) => missingLabel[m] ?? m).join(', ')}. `
                : 'Profil sudah lengkap, tetapi belum diajukan. '}
              {owner && !owner.emailVerifiedAt
                ? 'Email pemilik akun belum diverifikasi; akun draf seperti ini dihapus otomatis 7 hari setelah mendaftar, kecuali Anda memverifikasinya manual.'
                : 'Anda bisa memverifikasinya manual bila data perusahaan sudah Anda pastikan.'}
            </Notice>
          )}

          <section>
            <h3 className="eyebrow mb-3">Profil perusahaan</h3>
            <Meta
              items={[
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
            <h3 className="eyebrow mb-3">Korespondensi</h3>
            <Meta
              items={[
                ['Nama kontak', c.contactName],
                ['Jabatan', c.contactPosition],
                ['Telepon', c.contactPhone],
                ['Email', c.contactEmail],
              ]}
            />
          </section>

          <section>
            <h3 className="eyebrow mb-3">Prodi yang dibutuhkan</h3>
            {c.studyPrograms.length ? (
              <ul className="flex flex-wrap gap-2">
                {c.studyPrograms.map((p) => (
                  <li key={p.studyProgramId} className="rounded-full border border-hairline px-3 py-1 text-body-sm text-ink">
                    {p.studyProgram.level} {p.studyProgram.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body-sm text-steel">Belum memilih prodi.</p>
            )}
          </section>

          {c.documents.length > 0 && (
            <section>
              <h3 className="eyebrow mb-3">Dokumen yang pernah diunggah</h3>
              <div className="flex flex-wrap gap-2">
                {c.documents.map((d) => (
                  <Button key={d.id} variant="secondary" onClick={() => openSigned(`/admin/companies/${c.id}/documents/${d.id}/url`)}>
                    {d.type.toUpperCase()} · {formatDate(d.createdAt)}
                  </Button>
                ))}
              </div>
            </section>
          )}

          <section>
            <h3 className="eyebrow mb-3">Anggota akun</h3>
            {c.members.length === 0 ? (
              <CreateAccountSection key={c.id} companyId={c.id} />
            ) : (
            <TableWrap>
              <table className="data-table">
                <thead><tr><th>Nama</th><th>Peran</th><th>Email</th><th>Telepon</th><th className="text-right">Aksi</th></tr></thead>
                <tbody>
                  {c.members.map((m, i) => (
                    <tr key={i}>
                      <th scope="row" className="font-medium text-ink">{m.user.name}</th>
                      <td>{memberRole[m.role] ?? m.role}</td>
                      <td>
                        <span className="block">{m.user.email ?? '—'}</span>
                        {m.user.email && (
                          <span className={m.user.emailVerifiedAt ? 'block text-caption text-success' : 'block text-caption text-warn'}>
                            {m.user.emailVerifiedAt ? 'Email terverifikasi' : 'Email belum diverifikasi'}
                          </span>
                        )}
                      </td>
                      <td>{m.user.phone ?? '—'}</td>
                      <td className="text-right">
                        <RowActions>
                          <IconButton icon="key" label={`Reset sandi ${m.user.name}`} onClick={() => setResetting(m.userId)} />
                        </RowActions>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
            )}
            {c.members.filter((m) => m.userId === resetting).map((m) => (
              <div key={m.userId} className="mt-4">
                <ResetMemberPassword companyId={c.id} member={{ userId: m.userId, name: m.user.name, email: m.user.email }} onDone={() => setResetting(null)} />
              </div>
            ))}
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
