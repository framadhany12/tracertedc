import type { AnswerValue, Question, QuestionCondition, Section } from '../../lib/types';

// Cermin dari apps/api/src/modules/tracer/conditions.ts. Server tetap memvalidasi ulang saat submit.

export type Answers = Map<string, AnswerValue>;

export const isChoice = (q: Question) => q.type === 'single_choice' || q.type === 'multiple_choice' || q.type === 'dropdown';

export const hasValue = (v: AnswerValue | undefined) =>
  v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0);

function conditionValue(q: Question | undefined, v: AnswerValue | undefined): string[] | string | undefined {
  if (!q || !hasValue(v)) return undefined;
  if (isChoice(q)) {
    const ids = (Array.isArray(v) ? v : [String(v)]).map(String);
    return q.options.filter((o) => ids.includes(o.id)).map((o) => o.value);
  }
  return String(v);
}

function matches(rule: QuestionCondition, answer: string[] | string | undefined) {
  const answered = answer !== undefined && !(Array.isArray(answer) && answer.length === 0);
  if (rule.operator === 'answered') return answered;
  if (!answered) return rule.operator === 'not_equals' || rule.operator === 'not_in';
  const given = Array.isArray(answer) ? answer : [answer];
  const expected = (Array.isArray(rule.value) ? rule.value : [rule.value]).map(String);
  const hit = given.some((g) => expected.includes(g));
  return rule.operator === 'equals' || rule.operator === 'in' ? hit : !hit;
}

export function visibleQuestions(sections: Section[], answers: Answers) {
  const all = sections.flatMap((s) => s.questions);
  const byId = new Map(all.map((q) => [q.id, q]));
  const visible = new Set<string>();
  for (const q of all) {
    if (!q.conditions.length) {
      visible.add(q.id);
      continue;
    }
    const groups = new Map<number, QuestionCondition[]>();
    q.conditions.forEach((c) => groups.set(c.groupNo, [...(groups.get(c.groupNo) ?? []), c]));
    const ok = [...groups.values()].some((g) =>
      g.every((c) => matches(c, conditionValue(byId.get(String(c.dependsOnQuestionId)), answers.get(String(c.dependsOnQuestionId))))),
    );
    if (ok) visible.add(q.id);
  }
  return visible;
}

export function sectionProgress(section: Section, visible: Set<string>, answers: Answers) {
  const required = section.questions.filter((q) => visible.has(q.id) && q.isRequired);
  const answered = required.filter((q) => hasValue(answers.get(q.id)));
  return { required: required.length, answered: answered.length, complete: answered.length === required.length };
}
