import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import { isPlainObject } from '../service-runtime/plain-object';
import { isOneOf } from '../service-runtime/names';

export interface DecisionQuestion {
  readonly question: string;
}

export const DECISION_MEMBERS = ['question'] as const;

export const MAXIMUM_QUESTION_LENGTH = 500;

export function validateDecisionRequest(body: unknown): DecisionQuestion {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isOneOf(member, DECISION_MEMBERS)) {
      problems.push({ field: member, message: 'is not a field of a decision request' });
    }
  }

  const question = body['question'];
  let questionValue = '';

  if (question === undefined) {
    problems.push({ field: 'question', message: 'is required' });
  } else if (typeof question !== 'string') {
    problems.push({ field: 'question', message: 'must be a string' });
  } else {
    const trimmed = question.trim();

    if (trimmed.length === 0) {
      problems.push({ field: 'question', message: 'must not be empty' });
    } else if (trimmed.length > MAXIMUM_QUESTION_LENGTH) {
      problems.push({
        field: 'question',
        message: `must be at most ${MAXIMUM_QUESTION_LENGTH} characters`,
      });
    } else {
      questionValue = trimmed;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { question: questionValue };
}
