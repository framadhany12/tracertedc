import { Body, Controller, Get, Injectable, Module, Put } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { AuthUser, CurrentUser, Public, ReqMeta, RequestMeta, Roles } from '../../common/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';

/**
 * Info situs yang diatur super admin: kontak person kampus (tampil di laman alumni & perusahaan)
 * dan tautan akreditasi (menu di landing page & laman alumni). Disimpan di tabel settings dengan prefiks "site.".
 */
const CONTACTS_KEY = 'site.contacts';
const ACCREDITATION_KEY = 'site.accreditation';

export type ContactAudience = 'alumni' | 'employer';
export interface ContactPerson {
  name: string;
  position: string | null;
  phone: string | null;
  email: string | null;
  /** Siapa yang melihat kontak ini. */
  audience: ContactAudience[];
}
export interface Accreditation {
  url: string;
  label: string;
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const emptyToNull = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() || null : value ?? null);

class ContactDto {
  @Transform(trim) @IsString() @MinLength(2, { message: 'Nama kontak minimal 2 karakter.' }) @MaxLength(150) name: string;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(150) position: string | null;
  @IsOptional()
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\+?[0-9][0-9 -]{7,18}$/, { message: 'Nomor telepon hanya angka, minimal 8 digit (contoh 62812xxxxxxx).' })
  phone: string | null;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @IsEmail({}, { message: 'Format email kontak tidak valid.' }) @MaxLength(150) email: string | null;
  @IsArray()
  @ArrayMinSize(1, { message: 'Pilih minimal satu: alumni atau perusahaan.' })
  @IsIn(['alumni', 'employer'], { each: true })
  audience: ContactAudience[];
}

export class ContactsDto {
  @IsArray() @ArrayMaxSize(12, { message: 'Maksimal 12 kontak.' }) @ValidateNested({ each: true }) @Type(() => ContactDto) contacts: ContactDto[];
}

export class AccreditationDto {
  /** Kosongkan untuk menyembunyikan menu Akreditasi. */
  @Transform(emptyToNull)
  @ValidateIf((_, v) => v !== null)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] }, { message: 'Tautan harus diawali https:// atau http://' })
  @MaxLength(500)
  url: string | null;
  @IsOptional() @Transform(emptyToNull) @ValidateIf((_, v) => v !== null) @IsString() @MaxLength(60) label: string | null;
}

@Injectable()
export class SiteInfoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  contacts() {
    return this.settings.get<ContactPerson[]>(CONTACTS_KEY, []);
  }

  accreditation() {
    return this.settings.get<Accreditation | null>(ACCREDITATION_KEY, null);
  }

  private async save(actor: AuthUser, key: string, value: Prisma.InputJsonValue, meta: RequestMeta) {
    const old = await this.prisma.setting.findUnique({ where: { key } });
    await this.prisma.setting.upsert({ where: { key }, create: { key, value, updatedById: actor.id }, update: { value, updatedById: actor.id } });
    await this.audit.log({
      userId: actor.id,
      action: 'settings.update',
      subjectType: 'setting',
      oldValues: { key, value: (old?.value ?? null) as Prisma.InputJsonValue },
      newValues: { key, value },
      meta,
    });
  }

  async saveContacts(actor: AuthUser, contacts: ContactDto[], meta: RequestMeta) {
    const clean: ContactPerson[] = contacts.map((c) => ({
      name: c.name,
      position: c.position ?? null,
      phone: c.phone ?? null,
      email: c.email?.toLowerCase() ?? null,
      audience: [...new Set(c.audience)],
    }));
    await this.save(actor, CONTACTS_KEY, clean as unknown as Prisma.InputJsonValue, meta);
    return clean;
  }

  async saveAccreditation(actor: AuthUser, dto: AccreditationDto, meta: RequestMeta) {
    const value: Accreditation | null = dto.url ? { url: dto.url, label: dto.label || 'Akreditasi' } : null;
    await this.save(actor, ACCREDITATION_KEY, value as unknown as Prisma.InputJsonValue, meta);
    return value;
  }
}

/** Untuk landing page (tanpa login). Kontak person sengaja tidak di sini: hanya untuk pengguna yang masuk. */
@Controller('public/site')
@Public()
export class PublicSiteController {
  constructor(private readonly site: SiteInfoService) {}

  @Get()
  async info() {
    return { accreditation: await this.site.accreditation() };
  }
}

@Controller('site')
export class SiteController {
  constructor(private readonly site: SiteInfoService) {}

  /** Kontak kampus sesuai peran: alumni melihat kontak untuk alumni, perusahaan melihat kontak untuk perusahaan. */
  @Roles('alumni', 'employer', 'admin_tracer', 'super_admin')
  @Get('contacts')
  async contacts(@CurrentUser() user: AuthUser) {
    const all = await this.site.contacts();
    const audience: ContactAudience | null = user.role === 'alumni' ? 'alumni' : user.role === 'employer' ? 'employer' : null;
    return audience ? all.filter((c) => c.audience.includes(audience)) : all;
  }
}

@Controller('super-admin/site-info')
@Roles('super_admin')
export class AdminSiteInfoController {
  constructor(private readonly site: SiteInfoService) {}

  @Get()
  async get() {
    return { contacts: await this.site.contacts(), accreditation: await this.site.accreditation() };
  }

  @Put('contacts')
  saveContacts(@CurrentUser() user: AuthUser, @Body() dto: ContactsDto, @ReqMeta() meta: RequestMeta) {
    return this.site.saveContacts(user, dto.contacts, meta);
  }

  @Put('accreditation')
  saveAccreditation(@CurrentUser() user: AuthUser, @Body() dto: AccreditationDto, @ReqMeta() meta: RequestMeta) {
    return this.site.saveAccreditation(user, dto, meta);
  }
}

@Module({ controllers: [PublicSiteController, SiteController, AdminSiteInfoController], providers: [SiteInfoService] })
export class SiteInfoModule {}
