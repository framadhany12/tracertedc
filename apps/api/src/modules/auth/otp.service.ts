import { HttpStatus, Injectable } from '@nestjs/common';
import type { Channel } from '@prisma/client';
import { randomInt } from 'crypto';
import { AppException } from '../../common/app-exception';
import { sha256 } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { MessagingService } from '../messaging/messaging.service';

const TTL_MS = 5 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_PER_HOUR = 5;

@Injectable()
export class OtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingService,
  ) {}

  private hash(userId: bigint, code: string) {
    return sha256(`${userId}:${code}`);
  }

  async send(user: { id: bigint; name: string }, channel: Channel, target: string) {
    const recent = await this.prisma.otpCode.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
    if (recent >= MAX_PER_HOUR) {
      throw new AppException('RATE_LIMITED', 'Kode sudah terlalu sering diminta. Coba lagi dalam satu jam.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.otpCode.create({
      data: { userId: user.id, channel, target, codeHash: this.hash(user.id, code), expiresAt: new Date(Date.now() + TTL_MS) },
    });
    await this.messaging.send({ userId: user.id, channel, purpose: 'otp', recipient: target, templateCode: 'otp', vars: { nama: user.name, kode: code } });
  }

  /** Kode benar → ditandai terverifikasi. Salah → percobaan bertambah, maks 5. */
  async verify(userId: bigint, channel: Channel, target: string, code: string) {
    const otp = await this.prisma.otpCode.findFirst({
      where: { userId, channel, target, verifiedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    const fail = (message: string) => new AppException('VALIDATION_FAILED', message, HttpStatus.UNPROCESSABLE_ENTITY, { channel });
    if (!otp) throw fail('Kode verifikasi kedaluwarsa. Minta kode baru.');
    if (otp.attempts >= MAX_ATTEMPTS) throw fail('Terlalu banyak percobaan. Minta kode baru.');
    if (otp.codeHash !== this.hash(userId, code.trim())) {
      await this.prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
      throw fail('Kode verifikasi salah.');
    }
    await this.prisma.otpCode.update({ where: { id: otp.id }, data: { verifiedAt: new Date() } });
  }
}
