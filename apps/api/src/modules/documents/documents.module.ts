import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Module, Param, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AchievementCategory, AlumniDocumentType, CompanyDocumentType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDate, IsEnum, IsOptional, IsString, IsUrl, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { AppException, forbidden, notFound } from '../../common/app-exception';
import { isUniversityScope } from '../../common/admin-scope';
import { AuthUser, CurrentUser, Roles } from '../../common/decorators';
import { CompanyId } from '../../common/decorators/company-id';
import { CompanyApprovedGuard } from '../../common/guards/company-approved.guard';
import { ParseBigIntPipe } from '../../common/ids';
import { MAX_UPLOAD_BYTES, StorageService } from '../../infra/storage.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AlumniService } from '../alumni/alumni.service';

const upload = FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } });

class AlumniDocumentDto {
  @IsEnum(AlumniDocumentType) type: AlumniDocumentType;
  @IsString() @MinLength(2) @MaxLength(150) title: string;
  @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() isPrimary?: boolean;
}

const emptyToUndefined = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || undefined : value);

/**
 * Satu entri di menu "Sertifikasi & pengalaman": sertifikasi, pelatihan, seminar, atau pengalaman organisasi.
 * Kolom dipakai bersama: name = nama sertifikasi/kegiatan/organisasi, issuer = penerbit/penyelenggara,
 * issuedAt/expiresAt = tanggal terbit & berlaku (sertifikasi) atau mulai & selesai (kegiatan/organisasi).
 */
class CertificationDto {
  @IsOptional() @IsEnum(AchievementCategory, { message: 'Jenis tidak dikenal.' }) category: AchievementCategory = 'sertifikasi';
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2, { message: 'Nama minimal 2 karakter.' })
  @MaxLength(200)
  name: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(200) issuer?: string;
  /** Jabatan/peran, untuk pengalaman organisasi. */
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(150) role?: string;
  @IsOptional() @Type(() => Date) @IsDate() issuedAt?: Date;
  @IsOptional() @Type(() => Date) @IsDate() expiresAt?: Date;
  /**
   * Wajib untuk sertifikasi, pelatihan, dan seminar (bukti sertifikat yang bisa dicek perusahaan, mis. Google Drive).
   * Opsional untuk organisasi karena sering tidak ada dokumen publiknya.
   */
  @Transform(emptyToUndefined)
  @ValidateIf((o: CertificationDto) => o.category !== 'organisasi' || o.credentialUrl !== undefined)
  @MaxLength(255, { message: 'Tautan maksimal 255 karakter.' })
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }, { message: 'Tautan bukti wajib diisi dan diawali https://' })
  credentialUrl?: string;
}

class CompanyDocumentDto {
  @IsEnum(CompanyDocumentType) type: CompanyDocumentType;
}

const safeName = (title: string, path: string) => `${title.replace(/[^\w\- ]/g, '').slice(0, 60) || 'dokumen'}${path.slice(path.lastIndexOf('.'))}`;

@Controller('alumni')
@Roles('alumni')
export class AlumniDocumentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly alumni: AlumniService,
  ) {}

  @Get('documents')
  async list(@CurrentUser() user: AuthUser) {
    const a = await this.alumni.forUser(user.id);
    return this.prisma.alumniDocument.findMany({ where: { alumniId: a.id, deletedAt: null }, orderBy: [{ isPrimary: 'desc' }, { createdAt: 'desc' }] });
  }

  @Post('documents')
  @UseInterceptors(upload)
  async create(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File, @Body() dto: AlumniDocumentDto) {
    const a = await this.alumni.forUser(user.id);
    this.storage.assertUpload(file);
    const filePath = await this.storage.save(`alumni/${a.id}`, file.originalname, file.buffer);
    const doc = await this.prisma.$transaction(async (tx) => {
      const isFirstCv = dto.type === 'cv' && !(await tx.alumniDocument.count({ where: { alumniId: a.id, type: 'cv', deletedAt: null } }));
      const primary = dto.type === 'cv' && (dto.isPrimary || isFirstCv);
      if (primary) await tx.alumniDocument.updateMany({ where: { alumniId: a.id, type: 'cv' }, data: { isPrimary: false } });
      return tx.alumniDocument.create({
        data: { alumniId: a.id, type: dto.type, title: dto.title, filePath, mimeType: file.mimetype, sizeBytes: file.size, isPrimary: primary },
      });
    });
    await this.alumni.refreshCompleteness(a.id);
    return doc;
  }

  @Post('documents/:id/primary')
  async primary(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const a = await this.alumni.forUser(user.id);
    const doc = await this.prisma.alumniDocument.findFirst({ where: { id, alumniId: a.id, type: 'cv', deletedAt: null } });
    if (!doc) throw notFound('CV');
    await this.prisma.$transaction([
      this.prisma.alumniDocument.updateMany({ where: { alumniId: a.id, type: 'cv' }, data: { isPrimary: false } }),
      this.prisma.alumniDocument.update({ where: { id }, data: { isPrimary: true } }),
    ]);
    return { ok: true };
  }

  /** Soft delete: lamaran yang memakai dokumen ini tetap bisa membuka snapshot-nya. */
  @Delete('documents/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const a = await this.alumni.forUser(user.id);
    const { count } = await this.prisma.alumniDocument.updateMany({ where: { id, alumniId: a.id, deletedAt: null }, data: { deletedAt: new Date(), isPrimary: false } });
    if (!count) throw notFound('Dokumen');
    await this.alumni.refreshCompleteness(a.id);
  }

  @Get('documents/:id/url')
  async url(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const a = await this.alumni.forUser(user.id);
    const doc = await this.prisma.alumniDocument.findFirst({ where: { id, alumniId: a.id } });
    if (!doc) throw notFound('Dokumen');
    return { url: this.storage.signedUrl(doc.filePath, safeName(doc.title, doc.filePath)) };
  }

  @Get('certifications')
  async certifications(@CurrentUser() user: AuthUser) {
    const a = await this.alumni.forUser(user.id);
    return this.prisma.alumniCertification.findMany({ where: { alumniId: a.id }, orderBy: [{ category: 'asc' }, { issuedAt: 'desc' }] });
  }

  @Post('certifications')
  async addCertification(@CurrentUser() user: AuthUser, @Body() dto: CertificationDto) {
    const a = await this.alumni.forUser(user.id);
    if (dto.issuedAt && dto.expiresAt && dto.expiresAt < dto.issuedAt) {
      const what = dto.category === 'sertifikasi' ? 'Tanggal berlaku sampai sebelum tanggal terbit.' : 'Tanggal selesai sebelum tanggal mulai.';
      throw new AppException('VALIDATION_FAILED', what, HttpStatus.UNPROCESSABLE_ENTITY);
    }
    return this.prisma.alumniCertification.create({ data: { ...dto, alumniId: a.id } });
  }

  @Delete('certifications/:id')
  @HttpCode(204)
  async removeCertification(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const a = await this.alumni.forUser(user.id);
    const { count } = await this.prisma.alumniCertification.deleteMany({ where: { id, alumniId: a.id } });
    if (!count) throw notFound('Data sertifikasi/pengalaman');
  }
}

@Controller('employer')
@Roles('employer')
export class CompanyDocumentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async companyId(userId: bigint) {
    const m = await this.prisma.companyUser.findUnique({ where: { userId }, include: { company: true } });
    if (!m) throw forbidden('Akun ini tidak terhubung ke perusahaan.');
    return m.company;
  }

  @Get('company/documents')
  async list(@CurrentUser() user: AuthUser) {
    const c = await this.companyId(user.id);
    return this.prisma.companyDocument.findMany({ where: { companyId: c.id }, orderBy: { createdAt: 'desc' } });
  }

  @Post('company/documents')
  @UseInterceptors(upload)
  async create(@CurrentUser() user: AuthUser, @UploadedFile() file: Express.Multer.File, @Body() dto: CompanyDocumentDto) {
    const c = await this.companyId(user.id);
    if (c.status === 'pending' || c.status === 'suspended') {
      throw new AppException('VALIDATION_FAILED', 'Dokumen tidak bisa diubah selama verifikasi atau suspend.', HttpStatus.CONFLICT);
    }
    this.storage.assertUpload(file);
    const filePath = await this.storage.save(`companies/${c.id}`, file.originalname, file.buffer);
    return this.prisma.companyDocument.create({ data: { companyId: c.id, type: dto.type, filePath } });
  }

  @Delete('company/documents/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const c = await this.companyId(user.id);
    if (c.status === 'pending' || c.status === 'approved') {
      throw new AppException('VALIDATION_FAILED', 'Dokumen perusahaan yang sedang atau sudah diverifikasi tidak bisa dihapus.', HttpStatus.CONFLICT);
    }
    const doc = await this.prisma.companyDocument.findFirst({ where: { id, companyId: c.id } });
    if (!doc) throw notFound('Dokumen');
    await this.prisma.companyDocument.delete({ where: { id } });
    await this.storage.remove(doc.filePath);
  }

  @Get('company/documents/:id/url')
  async url(@CurrentUser() user: AuthUser, @Param('id', ParseBigIntPipe) id: bigint) {
    const c = await this.companyId(user.id);
    const doc = await this.prisma.companyDocument.findFirst({ where: { id, companyId: c.id } });
    if (!doc) throw notFound('Dokumen');
    return { url: this.storage.signedUrl(doc.filePath, safeName(doc.type, doc.filePath)) };
  }

  /** CV snapshot saat melamar; tetap bisa dibuka walau alumni sudah menghapus/mengganti CV. */
  @Get('applications/:id/cv-url')
  @UseGuards(CompanyApprovedGuard)
  async cv(@CompanyId() companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    const app = await this.prisma.jobApplication.findUnique({ where: { id }, include: { jobPosting: true, cvDocument: true } });
    if (!app || app.jobPosting.companyId !== companyId || !app.cvDocument) throw notFound('CV');
    return { url: this.storage.signedUrl(app.cvDocument.filePath, safeName(app.cvDocument.title, app.cvDocument.filePath)) };
  }
}

@Controller('admin/companies')
@Roles('admin_tracer', 'super_admin')
export class AdminCompanyDocumentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  @Get(':companyId/documents/:id/url')
  async url(@CurrentUser() user: AuthUser, @Param('companyId', ParseBigIntPipe) companyId: bigint, @Param('id', ParseBigIntPipe) id: bigint) {
    if (!(await isUniversityScope(this.prisma, user))) throw forbidden();
    const doc = await this.prisma.companyDocument.findFirst({ where: { id, companyId } });
    if (!doc) throw notFound('Dokumen');
    return { url: this.storage.signedUrl(doc.filePath, safeName(doc.type, doc.filePath)) };
  }
}

@Module({ controllers: [AlumniDocumentsController, CompanyDocumentsController, AdminCompanyDocumentsController] })
export class DocumentsModule {}
