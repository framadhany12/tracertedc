import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

// Login dibatasi per IP + username (spec), agar satu IP kampus tidak mengunci semua pengguna.
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const identifier = typeof req.body?.identifier === 'string' ? req.body.identifier.trim().toLowerCase() : '';
    return identifier ? `${req.ip}:${identifier}` : req.ip;
  }
}
