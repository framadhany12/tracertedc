import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { PortalLocked } from '../../components/status';
import { Badge, Button, Card, EmptyState, ErrorState, Loading, Notice, PageHeader } from '../../components/ui';
import { ApiError, get, post } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { workModeLabel } from '../../lib/labels';

interface Invitation {
  id: string;
  message: string | null;
  status: 'sent' | 'accepted' | 'declined' | 'expired';
  createdAt: string;
  jobPosting: { id: string; title: string; city: string | null; workMode: string; deadline: string; status: string; company: { name: string } };
}

const statusLabel = { accepted: 'Diterima', declined: 'Ditolak', expired: 'Kedaluwarsa' } as const;

export function InvitationsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const query = useQuery({ queryKey: ['invitations'], queryFn: () => get<Invitation[]>('/alumni/invitations') });
  const respond = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => post<{ status: string }>(`/alumni/invitations/${id}/${accept ? 'accept' : 'decline'}`),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['conversations'] });
      if (r.status === 'accepted') navigate('/lamaran');
    },
  });

  if (query.isPending) return <Loading what="undangan" />;
  if (query.error instanceof ApiError && query.error.code === 'TRACER_NOT_COMPLETED') return <PortalLocked />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  return (
    <div>
      <PageHeader eyebrow="Job portal" title="Undangan perusahaan">
        Perusahaan mitra bisa mengundang Anda bila Anda mengizinkan profil ditemukan. Menerima undangan sama dengan melamar, dan percakapan dengan perusahaan langsung terbuka.
      </PageHeader>
      {respond.error && (
        <div className="mb-4">
          <Notice tone="error">{(respond.error as Error).message}</Notice>
        </div>
      )}
      {!query.data.length ? (
        <EmptyState title="Belum ada undangan">Aktifkan "Izinkan perusahaan mitra menemukan profil saya" di halaman Profil agar perusahaan bisa mengundang Anda.</EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {query.data.map((inv) => (
            <Card key={inv.id}>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h2 className="text-h5">{inv.jobPosting.title}</h2>
                  <p className="text-body-sm text-steel">
                    {inv.jobPosting.company.name} · {[inv.jobPosting.city, workModeLabel[inv.jobPosting.workMode]].filter(Boolean).join(' · ')} · tutup {formatDate(inv.jobPosting.deadline)}
                  </p>
                </div>
                {inv.status !== 'sent' && <Badge tone={inv.status === 'accepted' ? 'success' : 'neutral'}>{statusLabel[inv.status]}</Badge>}
              </div>
              {inv.message && <p className="mt-3 whitespace-pre-line text-body-md text-charcoal">{inv.message}</p>}
              {inv.status === 'sent' && (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button busy={respond.isPending && respond.variables?.id === inv.id && respond.variables.accept} onClick={() => respond.mutate({ id: inv.id, accept: true })}>
                    Terima & lamar
                  </Button>
                  <Button variant="secondary" busy={respond.isPending && respond.variables?.id === inv.id && !respond.variables.accept} onClick={() => respond.mutate({ id: inv.id, accept: false })}>
                    Tolak
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
