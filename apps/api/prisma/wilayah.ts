import type { PrismaClient } from '@prisma/client';
import { readFileSync } from 'fs';
import { join } from 'path';

interface WilayahData {
  countries: { code: string; name: string }[];
  provinces: { code: string; countryCode: string | null; name: string }[];
  regencies: { code: string; provinceCode: string; name: string }[];
}

export function readWilayah(): WilayahData {
  return JSON.parse(readFileSync(join(__dirname, 'data', 'master-wilayah.json'), 'utf8'));
}

/** Isi tabel master wilayah. Kode yang sudah ada dilewati, jadi aman dijalankan berulang. */
export async function loadWilayah(prisma: PrismaClient) {
  const data = readWilayah();
  const c = await prisma.regionCountry.createMany({ data: data.countries, skipDuplicates: true });
  const p = await prisma.regionProvince.createMany({ data: data.provinces, skipDuplicates: true });
  const r = await prisma.regionRegency.createMany({ data: data.regencies, skipDuplicates: true });
  return { countries: c.count, provinces: p.count, regencies: r.count };
}
