import { describeType } from '../response/answer-failure';
import type { Failure } from '../response/answer-failure';
import { stripReasoning, unwrapCodeFence } from '../response/answer-parser';

export type Decision = 'YES' | 'NO';

export const DECISIONS: readonly Decision[] = ['YES', 'NO'];

const DECISION_RULE = 'must be exactly YES or NO';

const NOT_A_DECISION = 'not YES or NO';

export type DecisionOutcome =
  { readonly ok: true; readonly decision: Decision } | { readonly ok: false; readonly failures: readonly Failure[] };

export function readDecision(answer: unknown): DecisionOutcome {
  if (typeof answer !== 'string') {
    return {
      ok: false,
      failures: [{ field: 'response', rule: DECISION_RULE, value: describeType(answer) }],
    };
  }

  const text = unwrapCodeFence(stripReasoning(answer)).trim();
  const decision = DECISIONS.find((candidate) => candidate.toLowerCase() === text.toLowerCase());

  if (decision === undefined) {
    return {
      ok: false,
      failures: [{ field: 'response', rule: DECISION_RULE, value: NOT_A_DECISION }],
    };
  }

  return { ok: true, decision };
}
