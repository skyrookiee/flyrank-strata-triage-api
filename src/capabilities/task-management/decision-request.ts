import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';

export interface DecisionQuestion {
  readonly question: string;
}

const REQUEST_MEMBERS = ['question'] as const;

const MAX_QUESTION_LENGTH = 500;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateDecisionRequest(body: unknown): DecisionQuestion {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!(REQUEST_MEMBERS as readonly string[]).includes(member)) {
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
    } else if (trimmed.length > MAX_QUESTION_LENGTH) {
      problems.push({
        field: 'question',
        message: `must be at most ${MAX_QUESTION_LENGTH} characters`,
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
