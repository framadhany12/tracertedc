import { useMutation, useQueryClient } from '@tanstack/react-query';
import { KeyboardEvent, useId, useMemo, useState } from 'react';
import { post } from '../lib/api';
import { relatedProgramIds, suggestSkills } from '../lib/skills';
import type { Skill, StudyProgramRef } from '../lib/types';
import { Button, cx, Input, Notice } from './ui';

const SUGGESTION_LIMIT = 24;
const norm = (s: string) => s.trim().replace(/\s+/g, ' ');

/**
 * Pilih keahlian dari master, atau ketik keahlian sendiri bila belum ada.
 * Nama yang sama dengan keahlian yang sudah ada (tanpa beda huruf besar/kecil) langsung dipilih, bukan dibuat ganda.
 */
export function SkillPicker({
  options,
  selected,
  onChange,
  createPath,
  disabled,
  programs = [],
  contextProgramIds = [],
}: {
  options: Skill[];
  selected: string[];
  onChange: (ids: string[]) => void;
  /** Endpoint pembuat keahlian baru, mis. /employer/jobs/skills. */
  createPath: string;
  disabled?: boolean;
  /** Master prodi (dengan departmentId) untuk menentukan prodi sejurusan. */
  programs?: StudyProgramRef[];
  /** Prodi konteks, mis. prodi target loker. Kosong = tampilkan semua keahlian. */
  contextProgramIds?: string[];
}) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [text, setText] = useState('');
  const [showAll, setShowAll] = useState(false);
  const byId = useMemo(() => new Map(options.map((s) => [s.id, s])), [options]);
  const query = norm(text).toLowerCase();
  const exact = query ? options.find((s) => s.name.toLowerCase() === query) : undefined;

  const related = relatedProgramIds(programs, contextProgramIds);
  // Tanpa kata kunci: keahlian sejurusan saja. Saat mengetik: semua keahlian (umum / lintas jurusan) ikut dicari.
  const matches = suggestSkills(options, related, query).filter((s) => !selected.includes(s.id));
  const shown = showAll || query ? matches : matches.slice(0, SUGGESTION_LIMIT);

  const select = (id: string) => {
    if (!selected.includes(id)) onChange([...selected, id]);
    setText('');
  };
  const create = useMutation({
    mutationFn: (name: string) => post<Skill>(createPath, { name }),
    onSuccess: (skill) => {
      // Masukkan ke cache master supaya langsung tampil tanpa memuat ulang.
      queryClient.setQueryData<Skill[]>(['skills'], (old) =>
        old?.some((s) => s.id === skill.id) ? old : [...(old ?? []), skill].sort((a, b) => a.name.localeCompare(b.name, 'id')),
      );
      select(skill.id);
    },
  });

  function add() {
    const name = norm(text);
    if (name.length < 2) return;
    if (exact) return select(exact.id);
    create.mutate(name);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      // Enter menambah keahlian, bukan mengirim form lowongan.
      e.preventDefault();
      add();
    }
  }

  const chip = 'inline-flex min-h-11 items-center gap-1 rounded-full border px-4 text-body-sm lg:min-h-9';

  return (
    <fieldset disabled={disabled}>
      <legend className="text-body-sm font-medium text-ink">Keahlian</legend>
      <p className="mt-1 text-caption text-steel">
        {related
          ? 'Daftar menampilkan keahlian di jurusan prodi target. Ketik untuk mencari keahlian umum atau lintas jurusan, atau tambah keahlian baru lalu tekan Enter.'
          : 'Pilih dari daftar, atau ketik keahlian yang Anda butuhkan lalu tekan Enter.'}
      </p>

      {selected.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" aria-label="Keahlian terpilih">
          {selected.map((id) => (
            <li key={id}>
              <button
                type="button"
                className={cx(chip, 'border-primary bg-primary text-on-primary')}
                onClick={() => onChange(selected.filter((x) => x !== id))}
                aria-label={`Hapus ${byId.get(id)?.name ?? 'keahlian'}`}
              >
                {byId.get(id)?.name ?? '…'}
                <span aria-hidden className="text-body-md leading-none">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor={inputId} className="sr-only">Cari atau tambah keahlian</label>
        <Input
          id={inputId}
          className="sm:flex-1"
          value={text}
          maxLength={60}
          placeholder="Cari atau tambah, mis. AUTOCAD, PLC SIEMENS, LAS MIG"
          onChange={(e) => {
            // Nama keahlian disimpan huruf besar; tampilkan sejak diketik.
            setText(e.target.value.toLocaleUpperCase('id-ID'));
            create.reset();
          }}
          onKeyDown={onKeyDown}
        />
        <Button type="button" variant="secondary" busy={create.isPending} disabled={norm(text).length < 2} onClick={add}>
          {exact ? (selected.includes(exact.id) ? 'Sudah dipilih' : 'Pilih') : 'Tambah keahlian'}
        </Button>
      </div>
      {create.error && <div className="mt-2"><Notice tone="error">{(create.error as Error).message}</Notice></div>}
      {query && !exact && norm(text).length >= 2 && (
        <p className="mt-2 text-caption text-steel">"{norm(text)}" belum ada di daftar; menekan Tambah akan menambahkannya.</p>
      )}

      {shown.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {shown.map((s) => (
            <button key={s.id} type="button" aria-pressed={false} onClick={() => select(s.id)} className={cx(chip, 'border-control text-ink hover:bg-surface')}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      {!query && !showAll && matches.length > SUGGESTION_LIMIT && (
        <button type="button" className="mt-2 inline-flex min-h-11 items-center text-body-sm font-medium text-brand-strong underline underline-offset-4 lg:min-h-9" onClick={() => setShowAll(true)}>
          Tampilkan semua ({matches.length})
        </button>
      )}
    </fieldset>
  );
}
