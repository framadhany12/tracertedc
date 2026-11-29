import { useState } from 'react';
import { formatDateTime } from '../../lib/format';
import type { TracerRevision } from '../../lib/types';
import { Badge, Checkbox, cx } from '../ui';

/**
 * Riwayat pengisian tracer: setiap pengiriman tampil apa adanya (hanya baca), terbaru di atas.
 * Jawaban yang berbeda dari pengisian sebelumnya ditandai "Berubah".
 */
export function RevisionHistory({ revisions, defaultOpen = false }: { revisions: TracerRevision[]; defaultOpen?: boolean }) {
  const [onlyChanged, setOnlyChanged] = useState(false);
  if (!revisions.length) return <p className="text-body-sm text-steel">Belum ada pengisian yang terkirim.</p>;
  const anyRevision = revisions.some((r) => !r.isInitial);

  return (
    <div className="flex flex-col gap-3">
      {anyRevision && <Checkbox label="Tampilkan hanya jawaban yang berubah" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />}
      <ol className="flex flex-col gap-3">
        {revisions.map((rev, i) => {
          const items = onlyChanged && !rev.isInitial ? rev.items.filter((x) => x.changed) : rev.items;
          const sections = [...new Set(items.map((x) => x.section))];
          return (
            <li key={rev.revisionNo}>
              <details open={defaultOpen && i === 0} className="group rounded-xl border border-hairline bg-panel">
                <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3">
                  <span className="text-body-sm font-semibold text-ink">Pengisian ke-{rev.revisionNo}</span>
                  <span className="text-body-sm text-steel">{formatDateTime(rev.submittedAt)}</span>
                  {i === 0 && <Badge tone="success">Terkini</Badge>}
                  {rev.isInitial ? <Badge>Pengisian awal</Badge> : <Badge tone="info">{rev.changedCount} jawaban berubah</Badge>}
                  <span aria-hidden className="ml-auto text-caption text-steel group-open:hidden">Lihat</span>
                  <span aria-hidden className="ml-auto hidden text-caption text-steel group-open:inline">Tutup</span>
                </summary>
                <div className="border-t border-hairline-soft px-4 py-3">
                  {!items.length && <p className="text-body-sm text-steel">Tidak ada jawaban yang berubah.</p>}
                  {sections.map((section) => (
                    <section key={section} className="mb-4 last:mb-0">
                      <h4 className="eyebrow mb-2">{section}</h4>
                      <dl className="flex flex-col gap-2">
                        {items
                          .filter((x) => x.section === section)
                          .map((x) => (
                            <div key={x.questionId} className={cx('grid gap-1 rounded-md px-2 py-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4', x.changed && 'bg-brand-soft')}>
                              <dt className="text-body-sm text-steel">
                                {x.code && <span className="mr-1 font-mono text-caption">{x.code}</span>}
                                {x.question}
                              </dt>
                              <dd className="text-body-sm text-ink">
                                {x.answer || <span className="text-steel">(dikosongkan)</span>}
                                {x.changed && <span className="ml-2"><Badge tone="info">Berubah</Badge></span>}
                              </dd>
                            </div>
                          ))}
                      </dl>
                    </section>
                  ))}
                </div>
              </details>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
