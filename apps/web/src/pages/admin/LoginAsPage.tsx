import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge, Button, EmptyState, ErrorState, Loading, Modal, Notice, PageHeader, SearchInput, TableWrap } from '../../components/ui';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';

interface TargetAdmin {
  id: string;
  name: string;
  email: string | null;
  status: string;
  lastLoginAt: string | null;
  scopes: string[];
  canImpersonate: boolean;
  reason: string | null;
}

interface DepartmentGroup {
  department: { id: string | null; name: string; code: string | null; isActive: boolean };
  admins: TargetAdmin[];
}

/**
 * "Login as" jurusan: super admin & admin universitas masuk sebagai akun admin jurusan/prodi
 * untuk melihat aplikasi persis seperti yang mereka lihat (data, menu, cakupan).
 */
export function LoginAsPage() {
  const { user, impersonate } = useAuth();
  const groups = useQuery({ queryKey: ['impersonation-targets'], queryFn: () => get<DepartmentGroup[]>('/auth/impersonation/targets') });
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<{ admin: TargetAdmin; department: string } | null>(null);
  const start = useMutation({ mutationFn: (id: string) => impersonate(id) });

  const needle = q.trim().toLowerCase();
  const shown = (groups.data ?? [])
    .map((g) => ({
      ...g,
      admins: g.admins.filter((a) => !needle || `${g.department.name} ${a.name} ${a.email ?? ''} ${a.scopes.join(' ')}`.toLowerCase().includes(needle)),
    }))
    .filter((g) => !needle || g.admins.length || g.department.name.toLowerCase().includes(needle));

  return (
    <>
      <PageHeader eyebrow="Akses" title="Login as jurusan">
        Masuk sebagai akun admin jurusan atau prodi untuk melihat aplikasi persis seperti yang mereka lihat. Sesi berlaku paling lama 2 jam, tidak bisa mengubah sandi atau autentikasi dua langkah akun tersebut, dan semua aksinya tercatat di log audit atas nama Anda. Kembali kapan saja lewat tombol "Kembali ke akun saya" di bagian atas halaman.
      </PageHeader>

      <div className="mb-4 max-w-md">
        <label className="sr-only" htmlFor="cari-jurusan">Cari jurusan atau admin</label>
        <SearchInput id="cari-jurusan" placeholder="Cari jurusan, prodi, atau nama admin" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {groups.isPending ? (
        <Loading what="jurusan" />
      ) : groups.isError ? (
        <ErrorState error={groups.error} retry={() => groups.refetch()} />
      ) : !shown.length ? (
        <EmptyState title={needle ? 'Tidak ada yang cocok' : 'Belum ada jurusan'}>
          {needle ? 'Coba kata kunci lain.' : 'Tambahkan jurusan dan akun admin jurusan di menu Jurusan & prodi dan Admin & cakupan.'}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {shown.map((g) => (
            <section key={g.department.id ?? 'none'} aria-labelledby={`jur-${g.department.id ?? 'none'}`} className="rounded-xl border border-hairline bg-panel">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline-soft px-4 py-3">
                <h2 id={`jur-${g.department.id ?? 'none'}`} className="text-h5">
                  {g.department.id ? `Jurusan ${g.department.name}` : g.department.name}
                  {g.department.code && <span className="ml-2 text-caption font-normal text-steel">{g.department.code}</span>}
                </h2>
                {!g.department.isActive && <Badge>Nonaktif</Badge>}
              </header>
              {g.admins.length ? (
                <TableWrap className="rounded-none border-0">
                  <table className="data-table min-w-[720px]">
                    <thead>
                      <tr>
                        <th>Admin</th>
                        <th>Cakupan</th>
                        <th>Terakhir masuk</th>
                        <th className="text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.admins.map((a) => (
                        <tr key={a.id}>
                          <th scope="row" className="font-normal">
                            <span className="block font-medium text-ink">{a.name}</span>
                            <span className="block text-caption text-steel">{a.email ?? '—'}</span>
                          </th>
                          <td className="text-charcoal">{a.scopes.join(', ')}</td>
                          <td className="whitespace-nowrap text-steel">{a.lastLoginAt ? formatDateTime(a.lastLoginAt) : 'Belum pernah'}</td>
                          <td className="text-right">
                            {a.canImpersonate ? (
                              <Button
                                variant="secondary"
                                onClick={() => {
                                  start.reset();
                                  setTarget({ admin: a, department: g.department.name });
                                }}
                              >
                                Login as
                              </Button>
                            ) : (
                              <span className="text-caption text-steel">{a.reason}</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableWrap>
              ) : (
                <p className="px-4 py-4 text-body-sm text-steel">
                  Belum ada akun admin untuk jurusan ini.
                  {user?.role === 'super_admin' ? ' Buat di menu Admin & cakupan.' : ' Minta super admin membuatnya.'}
                </p>
              )}
            </section>
          ))}
        </div>
      )}

      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title={target ? `Login as ${target.admin.name}?` : 'Login as'}
        footer={
          <>
            <Button variant="ghost" onClick={() => setTarget(null)}>Batal</Button>
            <Button busy={start.isPending} onClick={() => target && start.mutate(target.admin.id)}>Masuk sebagai akun ini</Button>
          </>
        }
      >
        {target && (
          <div className="flex flex-col gap-3 text-body-sm text-charcoal">
            <p>
              Anda akan melihat aplikasi sebagai <strong>{target.admin.name}</strong> ({target.admin.scopes.join(', ')}, jurusan {target.department}). Sesi Anda saat ini diakhiri dan diganti sesi login as selama paling lama 2 jam.
            </p>
            <p>Perubahan data yang Anda lakukan tercatat sebagai aksi akun ini dengan penanda bahwa Andalah yang melakukannya.</p>
            {start.error ? <Notice tone="error">{(start.error as Error).message}</Notice> : null}
          </div>
        )}
      </Modal>
    </>
  );
}
