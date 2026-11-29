import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AccreditationDto, ContactsDto } from './site-info.module';

const errorsOf = async <T extends object>(cls: new () => T, body: object) => {
  const errors = await validate(plainToInstance(cls, body));
  const flat = (es: typeof errors): string[] => es.flatMap((e) => [...Object.values(e.constraints ?? {}), ...flat(e.children ?? [])]);
  return flat(errors);
};

const contact = (over: object = {}) => ({ name: 'Dewi Lestari', position: 'Pusat Karier', phone: '6281234567890', email: 'karier@tedc.ac.id', audience: ['alumni'], ...over });

describe('site info: kontak person', () => {
  it('menerima kontak lengkap dan kontak hanya-nama', async () => {
    expect(await errorsOf(ContactsDto, { contacts: [contact(), contact({ position: '', phone: '', email: '' })] })).toEqual([]);
  });

  it('menolak nomor, email, dan sasaran yang tidak valid', async () => {
    expect(await errorsOf(ContactsDto, { contacts: [contact({ phone: 'telp kantor' })] })).toHaveLength(1);
    expect(await errorsOf(ContactsDto, { contacts: [contact({ email: 'bukan-email' })] })).toHaveLength(1);
    expect(await errorsOf(ContactsDto, { contacts: [contact({ audience: [] })] })).toContain('Pilih minimal satu: alumni atau perusahaan.');
    expect((await errorsOf(ContactsDto, { contacts: [contact({ audience: ['publik'] })] })).length).toBeGreaterThan(0);
  });

  it('membatasi jumlah kontak', async () => {
    expect(await errorsOf(ContactsDto, { contacts: Array.from({ length: 13 }, () => contact()) })).toContain('Maksimal 12 kontak.');
  });
});

describe('site info: akreditasi', () => {
  it('menerima tautan http(s) atau kosong (menyembunyikan menu)', async () => {
    expect(await errorsOf(AccreditationDto, { url: 'https://banpt.or.id/sertifikat/tedc', label: 'Akreditasi' })).toEqual([]);
    expect(await errorsOf(AccreditationDto, { url: '', label: '' })).toEqual([]);
  });

  it('menolak skema berbahaya dan teks bukan tautan', async () => {
    expect((await errorsOf(AccreditationDto, { url: 'javascript:alert(1)' })).length).toBeGreaterThan(0);
    expect((await errorsOf(AccreditationDto, { url: 'banpt.or.id' })).length).toBeGreaterThan(0);
  });
});
