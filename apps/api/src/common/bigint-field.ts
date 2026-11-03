import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDefined, ValidateBy } from 'class-validator';

/**
 * Field id (BigInt) wajib di DTO. Perlu dekorator validator agar tidak dibuang `whitelist`,
 * dan input bukan angka ditolak sebagai 400 alih-alih melempar dari BigInt().
 */
export function BigIntField() {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'bigint' ? value : /^\d+$/.test(String(value ?? '')) ? BigInt(String(value)) : value)),
    IsDefined(),
    ValidateBy({ name: 'isBigIntId', validator: { validate: (v) => typeof v === 'bigint', defaultMessage: () => 'ID tidak valid.' } }),
  );
}
