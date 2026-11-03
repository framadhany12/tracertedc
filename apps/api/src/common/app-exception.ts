import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode } from '@tracer/shared';

export class AppException extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly meta?: Record<string, unknown>,
  ) {
    super({ code, message, meta }, status);
  }
}

export const notFound = (what: string) => new AppException('NOT_FOUND', `${what} tidak ditemukan.`, HttpStatus.NOT_FOUND);
export const forbidden = (message = 'Anda tidak punya akses ke data ini.') =>
  new AppException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
