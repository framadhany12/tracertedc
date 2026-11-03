import { HttpStatus, Injectable } from '@nestjs/common';
import { authenticator } from 'otplib';
import { toDataURL } from 'qrcode';
import { AppException } from '../../common/app-exception';
import { ActiveAccountGuard } from '../../common/guards/active-account.guard';
import { decrypt, encrypt } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../settings/settings.service';

authenticator.options = { window: 1 };

interface StoredSecret {
  secret: string;
  confirmed: boolean;
}

export function readSecret(value: string | null): StoredSecret | null {
  if (!value) return null;
  try {
    return JSON.parse(decrypt(value)) as StoredSecret;
  } catch {
    return null;
  }
}

/** Secret disimpan terenkripsi; baru aktif setelah kode pertama dikonfirmasi. */
@Injectable()
export class TwoFactorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async setup(userId: bigint) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (readSecret(user.twoFactorSecret)?.confirmed) {
      throw new AppException('CONFLICT', 'Autentikasi dua langkah sudah aktif.', HttpStatus.CONFLICT);
    }
    const secret = authenticator.generateSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: encrypt(JSON.stringify({ secret, confirmed: false })) } });
    const issuer = String(await this.settings.get('institution.name', 'Tracer Study'));
    const uri = authenticator.keyuri(user.email ?? user.username ?? String(user.id), issuer, secret);
    return { secret, uri, qr: await toDataURL(uri) };
  }

  async confirm(userId: bigint, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const stored = readSecret(user.twoFactorSecret);
    if (!stored) throw new AppException('VALIDATION_FAILED', 'Mulai pengaturan autentikasi dua langkah dulu.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (!authenticator.check(code.trim(), stored.secret)) {
      throw new AppException('VALIDATION_FAILED', 'Kode tidak cocok. Pastikan jam di ponsel Anda tepat.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    await this.prisma.user.update({ where: { id: userId }, data: { twoFactorSecret: encrypt(JSON.stringify({ ...stored, confirmed: true })) } });
    ActiveAccountGuard.invalidate(userId);
  }

  check(secretValue: string | null, code: string) {
    const stored = readSecret(secretValue);
    return !!stored?.confirmed && authenticator.check(code.trim(), stored.secret);
  }
}
