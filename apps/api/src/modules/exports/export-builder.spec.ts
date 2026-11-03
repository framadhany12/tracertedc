import { buildExport, MappingColumn } from './export-builder';

const mappings: MappingColumn[] = [
  { columnOrder: 2, columnHeader: 'nmmhsmsmh', sourceType: 'alumni_field', sourceKey: 'name', valueMap: null, isRequired: true },
  { columnOrder: 1, columnHeader: 'nimhsmsmh', sourceType: 'alumni_field', sourceKey: 'nim', valueMap: null, isRequired: true },
  { columnOrder: 3, columnHeader: 'f8', sourceType: 'question_code', sourceKey: 'f8', valueMap: { bekerja: '1', studi_lanjut: '4' }, isRequired: true },
  { columnOrder: 4, columnHeader: 'kdptimsmh', sourceType: 'formula', sourceKey: 'kode_pt', valueMap: null, isRequired: false },
  { columnOrder: 5, columnHeader: 'iku', sourceType: 'iku_field', sourceKey: 'counts_for_iku1', valueMap: null, isRequired: false },
];

describe('buildExport', () => {
  const out = buildExport(
    mappings,
    [
      { alumni: { nim: '1', name: 'A' }, answers: { f8: 'bekerja' }, iku: { counts_for_iku1: true } },
      { alumni: { nim: '2', name: 'B' }, answers: {}, iku: { counts_for_iku1: null } },
    ],
    { kode_pt: '041234' },
  );

  it('keeps header order exactly as the active template', () => {
    expect(out.header).toEqual(['nimhsmsmh', 'nmmhsmsmh', 'f8', 'kdptimsmh', 'iku']);
  });

  it('applies value maps, formulas and boolean coding', () => {
    expect(out.rows[0]).toEqual(['1', 'A', '1', '041234', '1']);
  });

  it('exports incomplete rows and lists them as warnings', () => {
    expect(out.rows).toHaveLength(2);
    expect(out.warnings).toEqual([{ row: 3, nim: '2', columns: ['f8'] }]);
  });
});
