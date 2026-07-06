import type { ErrorDetail } from '../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../service-runtime/errors/service-error';
import { checkDescription, checkTitle } from './domain/task-rules';

export interface ClassificationOverride {
  readonly title?: string;
  readonly description?: string;
}

const OVERRIDE_MEMBERS = ['title', 'description'] as const;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateClassificationOverride(body: unknown): ClassificationOverride {
  if (body === undefined || body === null) {
    return {};
  }

  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!(OVERRIDE_MEMBERS as readonly string[]).includes(member)) {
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
      const checked = checkTitle(title);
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
      const checked = checkDescription(description);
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
