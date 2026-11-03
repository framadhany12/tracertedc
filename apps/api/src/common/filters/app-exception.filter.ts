import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { AppException } from '../app-exception';

// Semua error keluar dengan bentuk {code, message, meta} agar interceptor React bisa bercabang per kode.
@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('AppExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof AppException) {
      return res.status(exception.getStatus()).json(exception.getResponse());
    }
    if (exception instanceof ThrottlerException) {
      return res
        .status(HttpStatus.TOO_MANY_REQUESTS)
        .json({ code: 'RATE_LIMITED', message: 'Terlalu banyak percobaan. Coba lagi dalam satu menit.' });
    }
    if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2002') {
      return res.status(HttpStatus.CONFLICT).json({ code: 'CONFLICT', message: 'Data yang sama sudah ada.' });
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse() as { message?: string | string[] };
      if (status === HttpStatus.BAD_REQUEST) {
        const messages = Array.isArray(body.message) ? body.message : [body.message ?? 'Data tidak valid.'];
        return res.status(status).json({ code: 'VALIDATION_FAILED', message: messages[0], meta: { messages } });
      }
      if (status === HttpStatus.UNAUTHORIZED) {
        return res.status(status).json({ code: 'UNAUTHORIZED', message: 'Sesi berakhir. Silakan masuk lagi.' });
      }
      if (status === HttpStatus.NOT_FOUND) {
        return res.status(status).json({ code: 'NOT_FOUND', message: 'Alamat tidak ditemukan.' });
      }
      return res.status(status).json({ code: 'FORBIDDEN', message: exception.message });
    }

    this.logger.error(exception);
    return res
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ code: 'INTERNAL', message: 'Terjadi kesalahan di server. Coba lagi beberapa saat.' });
  }
}
