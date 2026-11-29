import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { MoneyInput } from '../../components/MoneyInput';
import { cx, Input, Select, Textarea } from '../../components/ui';
import { get } from '../../lib/api';
import type { AnswerValue, Question } from '../../lib/types';

interface Props {
  question: Question;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue) => void;
  disabled: boolean;
  missing: boolean;
  /** Untuk isian kota/kabupaten: kode provinsi yang dipilih di bagian yang sama. */
  regionParent?: string | null;
}

type Region = { code: string; name: string };

/** Pilihan wilayah berkode master Kemdiktisaintek (negara → provinsi → kota/kabupaten). */
function RegionSelect({ level, parent, value, onChange, common }: { level: 'country' | 'province' | 'regency'; parent?: string | null; value: string; onChange: (v: string | null) => void; common: Record<string, unknown> }) {
  const path =
    level === 'country' ? '/master/regions/countries' : level === 'province' ? '/master/regions/provinces?country=ID' : parent ? `/master/regions/regencies?province=${parent}` : null;
  const list = useQuery({ queryKey: ['regions', path], queryFn: () => get<Region[]>(path!), enabled: !!path, staleTime: Infinity });
  // Indonesia di urutan teratas; sisanya alfabetis dari server.
  const items = level === 'country' && list.data ? [...list.data.filter((c) => c.code === 'ID'), ...list.data.filter((c) => c.code !== 'ID')] : list.data ?? [];
  const placeholder = level === 'country' ? 'Pilih negara' : level === 'province' ? 'Pilih provinsi' : parent ? 'Pilih kabupaten/kota' : 'Pilih provinsi lebih dulu';
  return (
    <Select {...common} value={value} disabled={Boolean(common.disabled) || !path || list.isPending} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{list.isPending && path ? 'Memuat…' : placeholder}</option>
      {items.map((r) => (
        <option key={r.code} value={r.code}>{r.name}</option>
      ))}
    </Select>
  );
}

export function QuestionInput({ question: q, value, onChange, disabled, missing, regionParent }: Props) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const describedBy = [q.helpText && helpId, missing && errorId].filter(Boolean).join(' ') || undefined;

  const heading = (
    <>
      <span className="text-body-md font-medium text-ink">
        {q.text}
        {!q.isRequired && <span className="ml-2 text-body-sm font-normal text-steel">(opsional)</span>}
      </span>
      {q.helpText && (
        <span id={helpId} className="mt-1 block text-body-sm text-steel">
          {q.helpText}
        </span>
      )}
    </>
  );
  const error = missing && (
    <p id={errorId} className="mt-2 text-body-sm text-error">
      Pertanyaan ini wajib dijawab.
    </p>
  );

  if (q.type === 'single_choice' || q.type === 'multiple_choice' || q.type === 'scale') {
    const multiple = q.type === 'multiple_choice';
    const selected = (Array.isArray(value) ? value : value === null || value === undefined ? [] : [String(value)]).map(String);
    const options =
      q.type === 'scale'
        ? Array.from({ length: (q.validation?.max ?? 5) - (q.validation?.min ?? 1) + 1 }, (_, i) => {
            const n = String((q.validation?.min ?? 1) + i);
            return { id: n, label: n };
          })
        : q.options;

    const toggle = (optionId: string) => {
      if (q.type === 'scale') return onChange(Number(optionId));
      if (!multiple) return onChange([optionId]);
      onChange(selected.includes(optionId) ? selected.filter((s) => s !== optionId) : [...selected, optionId]);
    };

    return (
      <fieldset aria-describedby={describedBy} aria-invalid={missing || undefined}>
        <legend className="mb-3">{heading}</legend>
        <div className={cx(q.type === 'scale' ? 'flex flex-wrap gap-2' : 'flex flex-col gap-2')}>
          {options.map((o) => {
            const checked = selected.includes(o.id);
            return (
              <label
                key={o.id}
                className={cx(
                  'flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-4 py-2 text-body-md',
                  q.type === 'scale' && 'min-w-11 justify-center px-0',
                  checked ? 'border-primary bg-surface text-ink' : 'border-hairline text-charcoal hover:border-control',
                  disabled && 'cursor-not-allowed opacity-60',
                )}
              >
                <input
                  type={multiple ? 'checkbox' : 'radio'}
                  name={id}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(o.id)}
                  className={cx('h-4 w-4 accent-[rgb(var(--primary))]', q.type === 'scale' && 'sr-only')}
                />
                <span>{o.label}</span>
              </label>
            );
          })}
        </div>
        {error}
      </fieldset>
    );
  }

  const common = {
    id,
    disabled,
    'aria-describedby': describedBy,
    'aria-invalid': missing || undefined,
  };

  let control;
  if (q.validation?.region) {
    control = <RegionSelect level={q.validation.region} parent={regionParent} value={typeof value === 'string' ? value : ''} onChange={onChange} common={common} />;
  } else if (q.type === 'dropdown') {
    const current = Array.isArray(value) ? value[0] ?? '' : '';
    control = (
      <Select {...common} value={current} onChange={(e) => onChange(e.target.value ? [e.target.value] : null)}>
        <option value="">Pilih salah satu</option>
        {q.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </Select>
    );
  } else if (q.type === 'number' && q.mapsTo === 'salary_amount') {
    // Nominal rupiah (F505): tampil dengan titik ribuan, tetap disimpan sebagai angka.
    control = (
      <MoneyInput
        {...common}
        placeholder="5.000.000"
        value={value === null || value === undefined ? '' : String(value)}
        onValueChange={(digits) => onChange(digits === '' ? null : Number(digits))}
      />
    );
  } else if (q.type === 'long_text') {
    control = <Textarea {...common} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} rows={4} />;
  } else {
    control = (
      <Input
        {...common}
        type={q.type === 'number' ? 'number' : q.type === 'date' ? 'date' : 'text'}
        inputMode={q.type === 'number' ? 'decimal' : undefined}
        value={value === null || value === undefined ? '' : String(value)}
        onChange={(e) => onChange(q.type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
      />
    );
  }

  return (
    <div>
      <label htmlFor={id} className="mb-3 block">
        {heading}
      </label>
      {control}
      {error}
    </div>
  );
}
