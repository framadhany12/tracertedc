import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeSkillName, relatedProgramIds, suggestSkills } from '../src/lib/skills.ts';

const programs = [
  { id: 'ti', departmentId: 'elektro' },
  { id: 'te', departmentId: 'elektro' },
  { id: 'tm', departmentId: 'mesin' },
  { id: 'lama', departmentId: null },
];
const skills = [
  { id: '1', name: 'PLC SIEMENS', studyProgramIds: ['te'] },
  { id: '2', name: 'AUTOCAD', studyProgramIds: ['tm'] },
  { id: '3', name: 'KOMUNIKASI', studyProgramIds: [] },
  { id: '4', name: 'PEMROGRAMAN PLC', studyProgramIds: ['ti', 'tm'] },
];

test('normalizeSkillName: rapikan spasi dan jadikan huruf besar', () => {
  assert.equal(normalizeSkillName('  data   analyst '), 'DATA ANALYST');
  assert.equal(normalizeSkillName('Las MIG'), 'LAS MIG');
});

test('relatedProgramIds: semua prodi sejurusan, null tanpa konteks', () => {
  assert.equal(relatedProgramIds(programs, []), null);
  assert.deepEqual([...relatedProgramIds(programs, ['ti'])!].sort(), ['te', 'ti']);
  assert.deepEqual([...relatedProgramIds(programs, ['lama'])!], ['lama']);
});

test('suggestSkills tanpa kata kunci hanya keahlian sejurusan', () => {
  const related = relatedProgramIds(programs, ['ti']);
  assert.deepEqual(suggestSkills(skills, related, '').map((s) => s.id), ['1', '4']);
  assert.deepEqual(suggestSkills(skills, null, '').map((s) => s.id), ['1', '2', '3', '4']);
});

test('suggestSkills dengan kata kunci mencari lintas jurusan, sejurusan lebih dulu', () => {
  const related = relatedProgramIds(programs, ['tm']);
  assert.deepEqual(suggestSkills(skills, related, 'plc').map((s) => s.id), ['4', '1']);
  assert.deepEqual(suggestSkills(skills, related, 'komun').map((s) => s.id), ['3']);
});
