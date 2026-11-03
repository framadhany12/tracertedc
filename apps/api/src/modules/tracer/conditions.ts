import type { ConditionOperator } from '@prisma/client';

export interface ConditionRule {
  dependsOnQuestionId: string;
  operator: ConditionOperator;
  value: unknown;
  groupNo: number;
}

/** Jawaban dinormalisasi: pilihan → array `value` opsi, lainnya → string. */
export type NormalizedAnswers = Map<string, string[] | string>;

function matches(rule: ConditionRule, answer: string[] | string | undefined): boolean {
  const answered = answer !== undefined && answer !== '' && !(Array.isArray(answer) && answer.length === 0);
  if (rule.operator === 'answered') return answered;
  if (!answered) return rule.operator === 'not_equals' || rule.operator === 'not_in';

  const given = Array.isArray(answer) ? answer : [answer];
  const expected = (Array.isArray(rule.value) ? rule.value : [rule.value]).map(String);
  const hit = given.some((g) => expected.includes(g));
  switch (rule.operator) {
    case 'equals':
    case 'in':
      return hit;
    case 'not_equals':
    case 'not_in':
      return !hit;
  }
}

/** Satu grup = AND, antar grup = OR. Tanpa aturan = selalu tampil. */
export function isVisible(rules: ConditionRule[], answers: NormalizedAnswers): boolean {
  if (!rules.length) return true;
  const groups = new Map<number, ConditionRule[]>();
  rules.forEach((r) => groups.set(r.groupNo, [...(groups.get(r.groupNo) ?? []), r]));
  return [...groups.values()].some((group) =>
    group.every((r) => matches(r, answers.get(r.dependsOnQuestionId))),
  );
}
