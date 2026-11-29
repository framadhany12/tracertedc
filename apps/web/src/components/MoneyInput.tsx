import { forwardRef, InputHTMLAttributes, useCallback, useLayoutEffect, useRef } from 'react';
import { caretAfterDigits, formatThousands, parseMoney } from '../lib/money';
import { cx, Input } from './ui';

export { formatThousands, parseMoney };

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  /** Nilai mentah berupa digit saja ("5000000"); string kosong = belum diisi. */
  value: string;
  onValueChange: (digits: string) => void;
};

/**
 * Input nominal rupiah: menampilkan "Rp 5.000.000" saat diketik, menyimpan "5000000".
 * Posisi kursor dipertahankan relatif terhadap digit, jadi mengetik/menghapus di tengah angka tetap nyaman.
 */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(function MoneyInput({ value, onValueChange, className, ...rest }, ref) {
  const inner = useRef<HTMLInputElement | null>(null);
  const caretDigits = useRef<number | null>(null);
  const setRefs = useCallback(
    (el: HTMLInputElement | null) => {
      inner.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  const display = formatThousands(parseMoney(value ?? ''));

  // Setelah teks diformat ulang, taruh kursor setelah jumlah digit yang sama seperti sebelum diformat.
  // Tanpa daftar dependensi: ketikan huruf tidak mengubah tampilan, tetapi React tetap mereset nilai input.
  useLayoutEffect(() => {
    const el = inner.current;
    const want = caretDigits.current;
    if (!el || want === null || document.activeElement !== el) return;
    caretDigits.current = null;
    const pos = caretAfterDigits(display, want);
    el.setSelectionRange(pos, pos);
  });

  return (
    <div className="relative">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-body-sm text-steel">Rp</span>
      <Input
        {...rest}
        ref={setRefs}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={cx('pl-10 tabular-nums', className)}
        value={display}
        onChange={(e) => {
          const raw = e.target.value;
          const caret = e.target.selectionStart ?? raw.length;
          caretDigits.current = parseMoney(raw.slice(0, caret)).length;
          onValueChange(parseMoney(raw));
        }}
      />
    </div>
  );
});
