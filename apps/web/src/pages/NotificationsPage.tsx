import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, cx, EmptyState, ErrorState, Loading, PageHeader } from '../components/ui';
import { get, post } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { NotificationItem } from '../lib/types';

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['notifications'], queryFn: () => get<{ items: NotificationItem[]; unread: number }>('/notifications') });
  const readAll = useMutation({
    mutationFn: () => post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (query.isPending) return <Loading what="notifikasi" />;
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;

  return (
    <div>
      <PageHeader
        title="Notifikasi"
        actions={
          query.data.unread > 0 && (
            <Button variant="secondary" busy={readAll.isPending} onClick={() => readAll.mutate()}>
              Tandai semua dibaca
            </Button>
          )
        }
      />
      {!query.data.items.length ? (
        <EmptyState title="Belum ada notifikasi">Kabar soal kuesioner, lamaran, dan verifikasi muncul di sini.</EmptyState>
      ) : (
        <ul className="divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
          {query.data.items.map((n) => {
            const body = (
              <>
                <p className={cx('text-body-md', n.readAt ? 'text-charcoal' : 'font-semibold text-ink')}>
                  {!n.readAt && <span className="sr-only">Belum dibaca: </span>}
                  {n.title}
                </p>
                {n.body && <p className="mt-0.5 text-body-sm text-charcoal">{n.body}</p>}
                <p className="mt-1 text-caption text-steel">{formatDateTime(n.createdAt)}</p>
              </>
            );
            return (
              <li key={n.id}>
                {n.data?.url ? (
                  <Link to={n.data.url} className="block p-4 hover:bg-surface-soft">
                    {body}
                  </Link>
                ) : (
                  <div className="p-4">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
