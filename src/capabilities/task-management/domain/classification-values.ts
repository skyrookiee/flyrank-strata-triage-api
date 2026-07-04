import { AiInvalidOutputError } from '../../service-runtime/errors/service-error';
import type { ClassificationOutcome } from './apply-classification';
import { checkCategory, checkPriority } from './task-rules';

export function toTaskClassification(result: {
  readonly category: string;
  readonly priority: string;
}): ClassificationOutcome {
  const category = checkCategory(result.category);
  const priority = checkPriority(result.priority);

  if (category.value === null || priority.value === null) {
    throw new AiInvalidOutputError();
  }

  return { category: category.value, priority: priority.value };
}
