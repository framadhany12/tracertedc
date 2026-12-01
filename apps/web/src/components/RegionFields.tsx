import { useQuery } from '@tanstack/react-query';
import { get } from '../lib/api';
import { cleanProvinceName, sameRegionName } from '../lib/region';
import { Field, Select } from './ui';

type Region = { code: string; name: string };

const STALE = Infinity; // master wilayah jarang berubah

export function useProvinces() {
  return useQuery({ queryKey: ['regions', 'provinces', 'ID'], queryFn: () => get<Region[]>('/master/regions/provinces?country=ID'), staleTime: STALE });
}

/**
 * Isian lokasi dari master wilayah Kemdiktisaintek: Provinsi → Kabupaten/Kota.
 * Nilai tetap disimpan sebagai nama (provinsi tanpa awalan "Prov.", kab/kota apa adanya, mis. "Kota Bandung"),
 * jadi kolom lama tetap kompatibel. Isian bebas lama yang tidak cocok dengan master tetap tampil sebagai
 * opsi "(isian lama)" sampai diganti, supaya tidak hilang diam-diam.
 *
 * Dirender sebagai dua <Field> bersebelahan (fragment) agar mengikuti grid induknya.
 */
export function RegionFields({
  province,
  city,
  onChange,
  withCity = true,
  required,
  disabled,
  provinceLabel = 'Provinsi',
  cityLabel = 'Kabupaten/kota',
  anyProvinceLabel,
}: {
  province: string;
  city?: string;
  onChange: (next: { province: string; city: string }) => void;
  /** false = hanya provinsi (mis. riwayat karier, filter talenta). */
  withCity?: boolean;
  required?: boolean;
  disabled?: boolean;
  provinceLabel?: string;
  cityLabel?: string;
  /** Teks opsi kosong provinsi, mis. "Semua provinsi" untuk filter. */
  anyProvinceLabel?: string;
}) {
  const provinces = useProvinces();
  const items = (provinces.data ?? []).map((p) => ({ code: p.code, name: cleanProvinceName(p.name) }));
  const selected = province ? items.find((p) => sameRegionName(p.name, province)) : undefined;
  const legacyProvince = province && provinces.data && !selected ? province : null;

  const regencies = useQuery({
    queryKey: ['regions', 'regencies', selected?.code],
    queryFn: () => get<Region[]>(`/master/regions/regencies?province=${selected!.code}`),
    enabled: withCity && !!selected,
    staleTime: STALE,
  });
  const cityValue = city ?? '';
  const selectedCity = cityValue ? regencies.data?.find((r) => sameRegionName(r.name, cityValue)) : undefined;
  const legacyCity = cityValue && (!selected || regencies.data) && !selectedCity ? cityValue : null;

  return (
    <>
      <Field label={provinceLabel} required={required}>
        {(p) => (
          <Select
            {...p}
            value={selected?.name ?? province}
            disabled={disabled || provinces.isPending}
            // Ganti provinsi = kab/kota lama tidak berlaku lagi.
            onChange={(e) => onChange({ province: e.target.value, city: e.target.value === province ? cityValue : '' })}
          >
            <option value="">{provinces.isPending ? 'Memuat…' : (anyProvinceLabel ?? 'Pilih provinsi')}</option>
            {legacyProvince && <option value={legacyProvince}>{legacyProvince} (isian lama)</option>}
            {items.map((x) => (
              <option key={x.code} value={x.name}>{x.name}</option>
            ))}
          </Select>
        )}
      </Field>
      {withCity && (
        <Field label={cityLabel} required={required}>
          {(p) => (
            <Select
              {...p}
              value={selectedCity?.name ?? cityValue}
              disabled={disabled || !selected || regencies.isPending}
              onChange={(e) => onChange({ province: selected?.name ?? province, city: e.target.value })}
            >
              <option value="">{!selected ? 'Pilih provinsi lebih dulu' : regencies.isPending ? 'Memuat…' : 'Pilih kabupaten/kota'}</option>
              {legacyCity && <option value={legacyCity}>{legacyCity} (isian lama)</option>}
              {regencies.data?.map((r) => (
                <option key={r.code} value={r.name}>{r.name}</option>
              ))}
            </Select>
          )}
        </Field>
      )}
    </>
  );
}
