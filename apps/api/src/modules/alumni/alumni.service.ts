import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException, forbidden } from '../../common/app-exception';
import { normalizePhone } from '../../infra/crypto';
import { PrismaService } from '../../prisma/prisma.service';

/** Satu butir syarat profil lengkap. Dipakai untuk persentase kelengkapan dan gerbang akses portal. */
export interface ProfileCheck {
  key: 'headline' | 'summary' | 'domicile' | 'email' | 'phone' | 'skills' | 'cv';
  label: string;
  done: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Injectable()
export class AlumniService {
  constructor(private readonly prisma: PrismaService) {}

  async forUser(userId: bigint) {
    const alumni = await this.prisma.alumni.findFirst({ where: { userId, deletedAt: null } });
    if (!alumni) throw forbidden('Akun ini tidak terhubung ke data alumni.');
    return alumni;
  }

  async profile(userId: bigint) {
    const alumni = await this.forUser(userId);
    const [data, checklist] = await Promise.all([
      this.prisma.alumni.findUniqueOrThrow({
        where: { id: alumni.id },
        include: {
          studyProgram: true,
          skills: { include: { skill: true } },
          documents: { where: { deletedAt: null } },
          user: { select: { emailVerifiedAt: true, phoneVerifiedAt: true } },
        },
      }),
      this.profileChecklist(alumni.id),
    ]);
    const { user, ...rest } = data;
    return {
      ...rest,
      emailLocked: !!user?.emailVerifiedAt,
      phoneLocked: !!user?.phoneVerifiedAt,
      checklist,
      profileComplete: checklist.every((c) => c.done),
    };
  }

  /**
   * Syarat profil lengkap sebelum alumni membuka lowongan, undangan, lamaran, dan seminar.
   * Semua butir bisa dilengkapi sendiri oleh alumni dari halaman Profil & dokumen.
   */
  async profileChecklist(alumniId: bigint): Promise<ProfileCheck[]> {
    const [a, skills, cv] = await Promise.all([
      this.prisma.alumni.findUniqueOrThrow({ where: { id: alumniId } }),
      this.prisma.alumniSkill.count({ where: { alumniId } }),
      this.prisma.alumniDocument.count({ where: { alumniId, type: 'cv', deletedAt: null } }),
    ]);
    return [
      { key: 'headline', label: 'Judul singkat profil', done: !!a.headline?.trim() },
      { key: 'summary', label: 'Ringkasan diri', done: !!a.summary?.trim() },
      { key: 'domicile', label: 'Provinsi & kota domisili', done: !!a.province?.trim() && !!a.city?.trim() },
      { key: 'email', label: 'Email', done: !!a.email },
      { key: 'phone', label: 'Nomor HP / WhatsApp', done: !!a.phone },
      { key: 'skills', label: 'Minimal satu keahlian', done: skills > 0 },
      { key: 'cv', label: 'CV terunggah', done: cv > 0 },
    ];
  }

  async updateProfile(
    userId: bigint,
    input: {
      headline?: string;
      summary?: string;
      province?: string;
      city?: string;
      openToWork?: boolean;
      talentVisible?: boolean;
      skillIds?: bigint[];
      email?: string;
      phone?: string;
    },
  ) {
    const alumni = await this.forUser(userId);
    const { skillIds, email: emailInput, phone: phoneInput, ...fields } = input;
    const contact = await this.contactChanges(alumni, userId, emailInput, phoneInput);
    await this.prisma.$transaction(async (tx) => {
      if (contact) {
        await tx.alumni.update({ where: { id: alumni.id }, data: { ...contact, contactMissing: !(contact.email ?? alumni.email) && !(contact.phone ?? alumni.phone) } });
        await tx.user.update({ where: { id: userId }, data: contact });
      }
      if (skillIds) {
        await tx.alumniSkill.deleteMany({ where: { alumniId: alumni.id } });
        if (skillIds.length) {
          await tx.alumniSkill.createMany({ data: skillIds.map((skillId) => ({ alumniId: alumni.id, skillId })) });
        }
      }
      await tx.alumni.update({ where: { id: alumni.id }, data: fields });
    });
    await this.refreshCompleteness(alumni.id);
    return this.profile(userId);
  }

  /**
   * Email & no HP diisi sendiri oleh alumni (data impor sering kosong).
   * Kontak yang sudah terverifikasi tidak bisa diganti dari sini; email harus unik antar akun.
   */
  private async contactChanges(alumni: { email: string | null; phone: string | null }, userId: bigint, emailInput?: string, phoneInput?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { emailVerifiedAt: true, phoneVerifiedAt: true } });
    const out: { email?: string | null; phone?: string | null } = {};
    if (emailInput !== undefined) {
      const email = emailInput.trim().toLowerCase() || null;
      if (email !== alumni.email) {
        if (user.emailVerifiedAt) throw new AppException('VALIDATION_FAILED', 'Email sudah terverifikasi. Hubungi admin tracer untuk menggantinya.', HttpStatus.UNPROCESSABLE_ENTITY);
        if (!email) throw new AppException('VALIDATION_FAILED', 'Email wajib diisi.', HttpStatus.UNPROCESSABLE_ENTITY);
        if (!EMAIL.test(email)) throw new AppException('VALIDATION_FAILED', 'Format email tidak valid.', HttpStatus.UNPROCESSABLE_ENTITY);
        const taken = await this.prisma.user.findFirst({ where: { email, NOT: { id: userId } }, select: { id: true } });
        if (taken) throw new AppException('VALIDATION_FAILED', 'Email ini sudah dipakai akun lain.', HttpStatus.UNPROCESSABLE_ENTITY);
        out.email = email;
      }
    }
    if (phoneInput !== undefined) {
      const raw = phoneInput.trim();
      const phone = raw ? normalizePhone(raw) : null;
      if (raw && !phone) throw new AppException('VALIDATION_FAILED', 'Nomor HP tidak valid. Gunakan format 08xx atau 62xx.', HttpStatus.UNPROCESSABLE_ENTITY);
      if (phone !== alumni.phone) {
        if (user.phoneVerifiedAt) throw new AppException('VALIDATION_FAILED', 'Nomor HP sudah terverifikasi. Hubungi admin tracer untuk menggantinya.', HttpStatus.UNPROCESSABLE_ENTITY);
        if (!phone) throw new AppException('VALIDATION_FAILED', 'Nomor HP wajib diisi.', HttpStatus.UNPROCESSABLE_ENTITY);
        out.phone = phone;
      }
    }
    return Object.keys(out).length ? out : null;
  }

  async refreshCompleteness(alumniId: bigint) {
    const checks = await this.profileChecklist(alumniId);
    await this.prisma.alumni.update({
      where: { id: alumniId },
      data: { profileCompleteness: Math.round((checks.filter((c) => c.done).length / checks.length) * 100) },
    });
  }

  /** Syarat minimum melamar (F1): CV terunggah, atau ringkasan + 1 skill. */
  async assertCanApply(alumniId: bigint) {
    const [alumni, skills, cv] = await Promise.all([
      this.prisma.alumni.findUniqueOrThrow({ where: { id: alumniId }, select: { summary: true } }),
      this.prisma.alumniSkill.count({ where: { alumniId } }),
      this.prisma.alumniDocument.findFirst({ where: { alumniId, type: 'cv', deletedAt: null }, orderBy: { isPrimary: 'desc' } }),
    ]);
    if (cv) return cv;
    if (alumni.summary?.trim() && skills > 0) return null;
    throw new AppException(
      'PROFILE_INCOMPLETE',
      'Lengkapi profil dulu: isi ringkasan dan minimal satu keahlian, atau unggah CV.',
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}
