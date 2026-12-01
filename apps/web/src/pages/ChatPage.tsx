import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge, Button, cx, EmptyState, ErrorState, Field, Loading, Notice, PageHeader, Textarea } from '../components/ui';
import { get, openSigned, post, upload } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDateTime } from '../lib/format';
import { getSocket } from '../lib/realtime';

interface ConversationRow {
  id: string;
  openedReason: 'interview' | 'invitation';
  company: { name: string };
  alumni: { name: string };
  jobApplication: { status: string; jobPosting: { title: string } } | null;
  lastMessage: { body: string | null; createdAt: string; hasAttachment: boolean } | null;
  unread: number;
  readOnly: boolean;
}

interface Message {
  id: string;
  body: string | null;
  senderUserId: string;
  readAt: string | null;
  createdAt: string;
  hasAttachment: boolean;
  sender: { name: string };
}

interface Thread {
  conversation: { id: string; company: { name: string }; alumni: { name: string }; job: string | null; readOnly: boolean; readOnlyAt: string | null };
  items: Message[];
  hasMore: boolean;
}

export function ChatPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const list = useQuery({ queryKey: ['conversations'], queryFn: () => get<ConversationRow[]>('/conversations') });
  const other = (c: ConversationRow) => (user?.role === 'alumni' ? c.company.name : c.alumni.name);

  return (
    <>
      <PageHeader eyebrow={user?.role === 'alumni' ? 'Karier' : 'Rekrutmen'} title="Pesan">
        Percakapan terbuka saat lamaran masuk tahap wawancara atau undangan perusahaan diterima.
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className={cx(id && 'hidden lg:block')}>
          {list.isPending ? (
            <Loading what="percakapan" />
          ) : list.isError ? (
            <ErrorState error={list.error} retry={() => list.refetch()} />
          ) : !list.data.length ? (
            <EmptyState title="Belum ada percakapan">
              {user?.role === 'alumni' ? 'Perusahaan akan menghubungi Anda di sini setelah mengundang wawancara.' : 'Undang pelamar ke tahap wawancara atau kirim undangan dari Cari talenta untuk membuka percakapan.'}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-hairline-soft rounded-xl border border-hairline bg-panel">
              {list.data.map((c) => (
                <li key={c.id}>
                  <Link to={`/pesan/${c.id}`} aria-current={c.id === id ? 'page' : undefined} className={cx('block p-4 hover:bg-surface-soft', c.id === id && 'bg-surface')}>
                    <div className="flex items-center justify-between gap-2">
                      <p className={cx('text-body-md', c.unread ? 'font-semibold text-ink' : 'text-ink')}>{other(c)}</p>
                      {c.unread > 0 && <span className="rounded-full bg-primary px-2 text-caption font-semibold text-on-primary">{c.unread}</span>}
                    </div>
                    <p className="text-caption text-steel">{c.jobApplication?.jobPosting.title ?? 'Undangan'}</p>
                    {c.lastMessage && <p className="mt-1 truncate text-body-sm text-charcoal">{c.lastMessage.body ?? 'Lampiran'}</p>}
                    {c.readOnly && <span className="mt-1 inline-block text-caption text-steel">Hanya baca</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={cx(!id && 'hidden lg:block')}>
          {id ? <ThreadView key={id} id={id} /> : <EmptyState title="Pilih percakapan" />}
        </div>
      </div>
    </>
  );
}

function ThreadView({ id }: { id: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const bottom = useRef<HTMLDivElement>(null);
  const [text, setText] = useState('');
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const thread = useInfiniteQuery({
    queryKey: ['messages', id],
    queryFn: ({ pageParam }) => get<Thread>(`/conversations/${id}/messages${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: '',
    getNextPageParam: (last) => (last.hasMore ? last.items[0]?.id : undefined),
  });

  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
  }, [thread.dataUpdatedAt, queryClient]);
  // Badan efek wajib blok: Chrome terbaru mengembalikan Promise dari scrollIntoView, dan React akan memanggilnya
  // sebagai fungsi clean-up saat pesan bertambah → "destroy is not a function" → seluruh halaman hilang (layar hitam).
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [thread.data?.pages[0]?.items.length]);

  const send = useMutation({
    mutationFn: async () => {
      const file = fileRef.current?.files?.[0];
      const socket = getSocket();
      if (!file && socket?.connected) {
        const ack = await socket.timeout(5000).emitWithAck('message:send', { conversationId: id, body: text });
        if (!ack.ok) throw new Error(ack.message ?? 'Pesan gagal dikirim.');
        return;
      }
      const fd = new FormData();
      if (text.trim()) fd.append('body', text);
      if (file) fd.append('file', file);
      await upload(`/conversations/${id}/messages`, fd);
    },
    onSuccess: () => {
      setText('');
      if (fileRef.current) fileRef.current.value = '';
      queryClient.invalidateQueries({ queryKey: ['messages', id] });
    },
  });
  const report = useMutation({
    mutationFn: () => post(`/messages/${reporting}/report`, { reason }),
    onSuccess: () => {
      setReporting(null);
      setReason('');
    },
  });

  if (thread.isPending) return <Loading what="pesan" />;
  if (thread.isError) return <ErrorState error={thread.error} retry={() => thread.refetch()} />;
  const meta = thread.data.pages[0].conversation;
  const messages = [...thread.data.pages].reverse().flatMap((p) => p.items);
  const otherName = user?.role === 'alumni' ? meta.company.name : meta.alumni.name;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    send.mutate();
  }

  return (
    <section aria-label={`Percakapan dengan ${otherName}`} className="flex min-h-[60vh] flex-col rounded-xl border border-hairline bg-panel">
      <header className="border-b border-hairline-soft p-4">
        <Link to="/pesan" className="mb-2 inline-flex min-h-11 items-center text-body-sm font-medium text-ink underline underline-offset-4 lg:hidden">
          Semua percakapan
        </Link>
        <p className="text-body-md font-semibold text-ink">{otherName}</p>
        {meta.job && <p className="text-caption text-steel">{meta.job}</p>}
      </header>

      <div className="flex-1 overflow-y-auto p-4" aria-live="polite">
        {thread.hasNextPage && (
          <div className="mb-4 text-center">
            <Button variant="ghost" busy={thread.isFetchingNextPage} onClick={() => thread.fetchNextPage()}>
              Muat pesan lama
            </Button>
          </div>
        )}
        {!messages.length && <p className="text-center text-body-sm text-steel">Belum ada pesan. Mulai percakapan di bawah.</p>}
        <ol className="flex flex-col gap-3">
          {messages.map((m) => {
            const mine = m.senderUserId === user?.id;
            return (
              <li key={m.id} className={cx('flex flex-col', mine ? 'items-end' : 'items-start')}>
                <div className={cx('max-w-[85%] rounded-lg px-4 py-2 text-body-md', mine ? 'bg-primary text-on-primary' : 'bg-surface text-ink')}>
                  {m.body && <p className="whitespace-pre-line break-words">{m.body}</p>}
                  {m.hasAttachment && (
                    <button type="button" className="mt-1 text-body-sm underline underline-offset-4" onClick={() => openSigned(`/messages/${m.id}/attachment-url`)}>
                      Unduh lampiran
                    </button>
                  )}
                </div>
                <p className="mt-1 text-caption text-steel">
                  {formatDateTime(m.createdAt)}
                  {mine && m.readAt && ' · dibaca'}
                  {!mine && (
                    <>
                      {' · '}
                      <button type="button" className="underline underline-offset-4" onClick={() => setReporting(m.id)}>
                        Laporkan
                      </button>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ol>
        <div ref={bottom} />
      </div>

      {reporting && (
        <form
          className="border-t border-hairline-soft p-4"
          onSubmit={(e) => {
            e.preventDefault();
            report.mutate();
          }}
        >
          <Field label="Alasan melaporkan pesan" hint="Admin kampus meninjau laporan ini." required>
            {(p) => <Textarea {...p} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />}
          </Field>
          {report.error && <div className="mt-2"><Notice tone="error">{(report.error as Error).message}</Notice></div>}
          <div className="mt-3 flex gap-2">
            <Button type="submit" variant="danger" busy={report.isPending} disabled={reason.trim().length < 5}>Kirim laporan</Button>
            <Button type="button" variant="ghost" onClick={() => setReporting(null)}>Batal</Button>
          </div>
        </form>
      )}
      {report.isSuccess && !reporting && <div className="border-t border-hairline-soft p-4"><Notice tone="success">Laporan terkirim ke admin kampus.</Notice></div>}

      {meta.readOnly ? (
        <div className="border-t border-hairline-soft p-4">
          <Badge tone="neutral">Percakapan ditutup</Badge>
          <p className="mt-2 text-body-sm text-steel">Riwayat tetap bisa dibaca, tetapi pesan baru tidak bisa dikirim.</p>
        </div>
      ) : (
        <form className="flex flex-col gap-2 border-t border-hairline-soft p-4" onSubmit={onSubmit}>
          <label htmlFor="chat-text" className="sr-only">
            Tulis pesan
          </label>
          <Textarea
            id="chat-text"
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={5000}
            placeholder="Tulis pesan"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (text.trim()) send.mutate();
              }
            }}
          />
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <label className="min-w-0 flex-1 text-body-sm text-steel sm:max-w-sm">
              <span className="sr-only">Lampiran</span>
              <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png" className="file-input" />
            </label>
            <Button type="submit" busy={send.isPending}>
              Kirim
            </Button>
          </div>
          {send.error && <Notice tone="error">{(send.error as Error).message}</Notice>}
        </form>
      )}
    </section>
  );
}
