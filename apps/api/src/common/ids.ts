import { HttpStatus, PipeTransform } from '@nestjs/common';
import { AppException } from './app-exception';

// Path param id → bigint; Prisma memakai BigInt untuk semua PK.
export class ParseBigIntPipe implements PipeTransform<string, bigint> {
  transform(value: string): bigint {
    if (!/^\d+$/.test(value)) throw new AppException('VALIDATION_FAILED', 'ID tidak valid.', HttpStatus.BAD_REQUEST);
    return BigInt(value);
  }
}

