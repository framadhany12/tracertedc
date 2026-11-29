import { useAuth } from '../lib/auth';
import { Notice } from './ui';

/**
 * Pengumuman untuk admin jurusan/prodi: info lowongan, rekrutmen, dan seminar dari mitra jurusan/prodi
 * disalurkan lewat unit yang mengelola kemitraan, supaya tetap terverifikasi sebelum tayang.
 * Admin universitas (pengelola mitra) tidak melihatnya.
 */
export function PartnerInfoNotice({ className }: { className?: string }) {
  const { user } = useAuth();
  if (!user || user.role !== 'admin_tracer' || user.adminScope === 'universitas') return null;
  return (
    <div className={className}>
      <Notice tone="info" title="Pengumuman untuk admin jurusan/program studi">
        Jika ada informasi lowongan kerja, rekrutmen, atau seminar dari mitra jurusan/program studi Anda, silakan hubungi{' '}
        <strong className="text-ink">Unit Humas dan Kerjasama</strong> atau <strong className="text-ink">Kemahasiswaan</strong> agar dapat
        diverifikasi dan ditayangkan di portal.
      </Notice>
    </div>
  );
}
