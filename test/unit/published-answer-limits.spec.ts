import { validateClassification } from '../../src/capabilities/ai-triage/response/classification-validator';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import {
  classificationSchema,
  taskSchema,
  workflowSchema,
} from '../../src/capabilities/task-management/openapi/task-schemas';
import { aDescription, aName, aText, aTitle, differences } from '../support/published-limits';
import type { PublishedLimit } from '../support/published-limits';

const PERMITTED = { categories: [...TASK_CATEGORIES], priorities: [...TASK_PRIORITIES] };

const aClassification = (reason: string, labels: readonly string[]): unknown => ({
  category: TASK_CATEGORIES[0],
  priority: TASK_PRIORITIES[0],
  confidence: 0.9,
  reason,
  suggestedLabels: labels,
});

const aReason = (size: number): boolean =>
  validateClassification(aClassification(aText(size), []), PERMITTED).length === 0;

const aLabelCount = (size: number): boolean =>
  validateClassification(
    aClassification(
      'a reason',
      Array.from({ length: Math.max(size, 0) }, () => 'a label'),
    ),
    PERMITTED,
  ).length === 0;

const aLabelLength = (size: number): boolean =>
  validateClassification(aClassification('a reason', [aText(size)]), PERMITTED).length === 0;

const LIMITS: readonly PublishedLimit[] = [
  { schema: taskSchema, member: 'title', kind: 'maxLength', accepts: aTitle },
  { schema: taskSchema, member: 'description', kind: 'maxLength', accepts: aDescription },
  { schema: workflowSchema, member: 'name', kind: 'maxLength', accepts: aName },
  { schema: classificationSchema, member: 'reason', kind: 'maxLength', accepts: aReason },
  { schema: classificationSchema, member: 'reason', kind: 'minLength', accepts: aReason },
  { schema: classificationSchema, member: 'suggestedLabels', kind: 'maxItems', accepts: aLabelCount },
  {
    schema: classificationSchema,
    member: 'suggestedLabels',
    kind: 'maxLength',
    ofItems: true,
    accepts: aLabelLength,
  },
];

describe('the published answer states the limits the domain enforces', () => {
  it('states the limit the domain enforces', () => {
    expect(differences(LIMITS)).toEqual([]);
  });
});
