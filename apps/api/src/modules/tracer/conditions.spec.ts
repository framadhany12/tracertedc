import { isVisible, NormalizedAnswers } from './conditions';

const answers = (entries: [string, string[] | string][]): NormalizedAnswers => new Map(entries);

describe('isVisible', () => {
  it('shows questions without rules', () => {
    expect(isVisible([], answers([]))).toBe(true);
  });

  it('matches choice answers by option value', () => {
    const rules = [{ dependsOnQuestionId: '1', operator: 'in' as const, value: ['bekerja', 'wiraswasta'], groupNo: 1 }];
    expect(isVisible(rules, answers([['1', ['bekerja']]]))).toBe(true);
    expect(isVisible(rules, answers([['1', ['studi_lanjut']]]))).toBe(false);
    expect(isVisible(rules, answers([]))).toBe(false);
  });

  it('ANDs rules in one group and ORs across groups', () => {
    const rules = [
      { dependsOnQuestionId: '1', operator: 'equals' as const, value: 'bekerja', groupNo: 1 },
      { dependsOnQuestionId: '2', operator: 'answered' as const, value: null, groupNo: 1 },
      { dependsOnQuestionId: '1', operator: 'equals' as const, value: 'wiraswasta', groupNo: 2 },
    ];
    expect(isVisible(rules, answers([['1', ['bekerja']]]))).toBe(false);
    expect(isVisible(rules, answers([['1', ['bekerja']], ['2', 'PT A']]))).toBe(true);
    expect(isVisible(rules, answers([['1', ['wiraswasta']]]))).toBe(true);
  });
});
