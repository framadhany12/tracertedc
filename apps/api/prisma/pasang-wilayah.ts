/**
 * Pasang master wilayah ke database yang sudah berjalan: `npm run db:wilayah -w @tracer/api`.
 * 1. Isi tabel wilayah dari prisma/data/master-wilayah.json.
 * 2. Pertanyaan berkode f5a0/f5a1/f5a2 memakai kode wilayah; f5a1 & f5a2 wajib dan hanya tampil bila f5a0 = ID.
 * 3. Jawaban teks lama ("Indonesia", "DKI Jakarta") diganti kodenya bila namanya cocok; sisanya dilaporkan.
 * Aman dijalankan berulang.
 */
import { PrismaClient } from '@prisma/client';
import { loadWilayah, readWilayah } from './wilayah';

const prisma = new PrismaClient();
const LEVEL = { f5a0: 'country', f5a1: 'province', f5a2: 'regency' } as const;
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/^prov(insi)?\.?\s+/, '')
    .replace(/\bkep\.\s*/g, 'kepulauan ')
    .replace(/\bkab\.\s*/g, 'kabupaten ')
    .replace(/\./g, '')
    .replace(/\s+/g, ' ')
    .trim();

async function main() {
  const loaded = await loadWilayah(prisma);
  console.log('Wilayah ditambahkan:', loaded);

  const data = readWilayah();
  const lookup = {
    country: new Map(data.countries.flatMap((c) => [[key(c.name), c.code], [key(c.code), c.code]])),
    province: new Map(data.provinces.map((p) => [key(p.name), p.code])),
    regency: new Map(data.regencies.map((r) => [key(r.name), r.code])),
  };
  const codes = { country: new Set(data.countries.map((c) => c.code)), province: new Set(data.provinces.map((p) => p.code)), regency: new Set(data.regencies.map((r) => r.code)) };

  const questions = await prisma.question.findMany({ where: { code: { in: Object.keys(LEVEL) } }, include: { conditions: true } });
  let updatedQuestions = 0;
  let addedConditions = 0;
  for (const q of questions) {
    const level = LEVEL[q.code as keyof typeof LEVEL];
    const validation = { ...((q.validation as object | null) ?? {}), region: level };
    await prisma.question.update({
      where: { id: q.id },
      data: {
        validation,
        isRequired: true,
        helpText: q.code === 'f5a2' ? 'Pilih provinsi lebih dulu.' : q.code === 'f5a1' ? null : q.helpText === 'Contoh: Indonesia.' ? null : q.helpText,
      },
    });
    updatedQuestions++;
    if (q.code === 'f5a0') continue;
    // Syarat "negara = Indonesia" merujuk f5a0 di bagian yang sama, ditambahkan ke setiap grup syarat yang ada.
    const country = await prisma.question.findFirst({ where: { questionnaireId: q.questionnaireId, sectionId: q.sectionId, code: 'f5a0' } });
    if (!country) continue;
    const groups = [...new Set(q.conditions.map((c) => c.groupNo))];
    for (const groupNo of groups.length ? groups : [0]) {
      if (q.conditions.some((c) => c.groupNo === groupNo && c.dependsOnQuestionId === country.id)) continue;
      await prisma.questionCondition.create({ data: { questionId: q.id, dependsOnQuestionId: country.id, operator: 'equals', value: 'ID', groupNo } });
      addedConditions++;
    }
  }
  console.log(`Pertanyaan wilayah diperbarui: ${updatedQuestions}, syarat "negara = Indonesia" ditambahkan: ${addedConditions}`);

  const answers = await prisma.tracerAnswer.findMany({ where: { questionId: { in: questions.map((q) => q.id) }, valueText: { not: null } }, include: { question: true } });
  let converted = 0;
  const unmatched: string[] = [];
  for (const a of answers) {
    const level = LEVEL[a.question.code as keyof typeof LEVEL];
    const text = a.valueText!;
    if (codes[level].has(text)) continue;
    const code = lookup[level].get(key(text)) ?? (level === 'regency' ? lookup.regency.get(key(`Kota ${text}`)) ?? lookup.regency.get(key(`Kabupaten ${text}`)) : undefined);
    if (code) {
      await prisma.tracerAnswer.update({ where: { id: a.id }, data: { valueText: code } });
      converted++;
    } else {
      unmatched.push(`${a.question.code}="${text}" (jawaban #${a.id})`);
    }
  }
  console.log(`Jawaban teks diubah ke kode: ${converted}`);
  if (unmatched.length) console.log(`Tidak cocok dengan master (perlu diperbaiki manual):\n  ${unmatched.join('\n  ')}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
