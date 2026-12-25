import type { Answers, Question } from './types';

function applies(q: Question, answers: Answers, revisit: boolean): boolean {
  if (!q.when) return true;
  if ('revisit' in q.when) return revisit;
  const value = answers[q.when.question] as string;
  return 'in' in q.when ? q.when.in.includes(value) : !q.when.not_in.includes(value);
}

/** The questions to ask, given the answers so far. Answers to questions that no longer apply are dropped. The server checks with the same rules. */
export function questionsFor(questions: Question[], answers: Answers, revisit: boolean) {
  const kept: Answers = {}, list: Question[] = [];
  for (const q of questions) {
    if (!applies(q, kept, revisit)) continue;
    list.push(q);
    if (answers[q.id] !== undefined) kept[q.id] = answers[q.id];
  }
  return { list, answers: kept };
}

export function answerLabel(q: Question, value: string | string[]): string {
  return value === 'unknown' ? 'Nem tudom' : [value].flat().map((v) => q.options[v]?.label ?? v).join(', ');
}
