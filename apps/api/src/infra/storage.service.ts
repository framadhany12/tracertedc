import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import { extname, join, normalize, resolve } from 'path';
import { AppException } from '../common/app-exception';
import { hmac, safeEqual } from './crypto';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MIME = ['application/pdf', 'image/jpeg', 'image/png'];

/** Disk privat: file tidak pernah disajikan statis, hanya lewat URL bertanda tangan berumur pendek. */
@Injectable()
export class StorageService {
  private readonly root: string;
  private readonly secret: string;

  constructor(config: ConfigService) {
    this.root = resolve(config.get('STORAGE_DIR', 'storage'));
    this.secret = config.get('FILE_SIGNING_SECRET') ?? config.getOrThrow('JWT_ACCESS_SECRET');
  }

  private abs(path: string) {
    const full = normalize(join(this.root, path));
    if (!full.startsWith(this.root)) throw new AppException('FORBIDDEN', 'Path file tidak valid.', HttpStatus.FORBIDDEN);
    return full;
  }

  assertUpload(file: Express.Multer.File | undefined, allowed = DOCUMENT_MIME) {
    if (!file) throw new AppException('VALIDATION_FAILED', 'Pilih file untuk diunggah.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (file.size > MAX_UPLOAD_BYTES) throw new AppException('VALIDATION_FAILED', 'Ukuran file maksimal 5 MB.', HttpStatus.UNPROCESSABLE_ENTITY);
    if (!allowed.includes(file.mimetype)) {
      throw new AppException('VALIDATION_FAILED', 'Format file harus PDF, JPG, atau PNG.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
  }

  async save(prefix: string, originalName: string, data: Buffer): Promise<string> {
    const path = `${prefix}/${randomUUID()}${extname(originalName).toLowerCase().slice(0, 10)}`;
    await fs.mkdir(this.abs(prefix), { recursive: true });
    await fs.writeFile(this.abs(path), data);
    return path;
  }

  async read(path: string) {
    return fs.readFile(this.abs(path));
  }

  stream(path: string) {
    return createReadStream(this.abs(path));
  }

  async remove(path: string) {
    await fs.rm(this.abs(path), { force: true });
  }

  /** URL unduh berlaku `ttlSeconds`; pemeriksaan hak akses dilakukan saat URL dibuat. */
  signedUrl(path: string, downloadName: string, ttlSeconds = 300) {
    const payload = Buffer.from(JSON.stringify({ p: path, n: downloadName, e: Date.now() + ttlSeconds * 1000 })).toString('base64url');
    return `/api/v1/files/${payload}.${hmac(payload, this.secret)}`;
  }

  verify(token: string): { path: string; name: string } {
    const [payload, sig] = token.split('.');
    if (!payload || !sig || !safeEqual(sig, hmac(payload, this.secret))) {
      throw new AppException('FORBIDDEN', 'Tautan unduhan tidak valid.', HttpStatus.FORBIDDEN);
    }
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { p: string; n: string; e: number };
    if (data.e < Date.now()) throw new AppException('TOKEN_EXPIRED', 'Tautan unduhan kedaluwarsa. Muat ulang halaman.', HttpStatus.GONE);
    return { path: data.p, name: data.n };
  }
}
