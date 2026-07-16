import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import { isPlainObject } from '../service-runtime/plain-object';
import { isOneOf } from '../service-runtime/names';
import { FIELD_RULES } from './domain/task-rules';

export interface ClassificationOverride {
  readonly title?: string;
  readonly description?: string;
}

export const OVERRIDE_MEMBERS = ['title', 'description'] as const;

export function validateClassificationOverride(body: unknown): ClassificationOverride {
  if (body === undefined || body === null) {
    return {};
  }

  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isOneOf(member, OVERRIDE_MEMBERS)) {
      problems.push({ field: member, message: 'is not a field of a classification override' });
    }
  }

  const title = body['title'];
  const description = body['description'];

  let titleValue: string | undefined;
  if (title !== undefined) {
    if (typeof title !== 'string') {
      problems.push({ field: 'title', message: 'must be a string' });
    } else {
      const checked = FIELD_RULES.title(title);
      if (checked.problem !== null) {
        problems.push(checked.problem);
      }
      titleValue = checked.value;
    }
  }

  let descriptionValue: string | undefined;
  if (description !== undefined) {
    if (typeof description !== 'string') {
      problems.push({ field: 'description', message: 'must be a string' });
    } else {
      const checked = FIELD_RULES.description(description);
      if (checked.problem !== null) {
        problems.push(checked.problem);
      }
      descriptionValue = checked.value;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return {
    ...(titleValue === undefined ? {} : { title: titleValue }),
    ...(descriptionValue === undefined ? {} : { description: descriptionValue }),
  };
}
