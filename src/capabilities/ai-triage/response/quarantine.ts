import type { Failure } from './answer-failure';
import { UNKNOWN_MEMBER_RULE } from './classification-validator';

const UNKNOWN_MEMBER = 'an unknown member';

export function describeBrokenRules(failures: readonly Failure[]): readonly string[] {
  return failures.map((failure) =>
    failure.rule === UNKNOWN_MEMBER_RULE ? `${UNKNOWN_MEMBER} ${failure.rule}` : `${failure.field} ${failure.rule}`,
  );
}
