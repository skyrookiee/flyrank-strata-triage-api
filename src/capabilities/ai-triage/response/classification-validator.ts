import { describeType, describeValue } from './answer-failure';
import type { Failure } from './answer-failure';
import { parseAnswer } from './answer-parser';

export interface PermittedValues {
  readonly categories: readonly string[];
  readonly priorities: readonly string[];
}

export interface Classification {
  readonly category: string;
  readonly priority: string;
  readonly confidence: number;
  readonly reason: string;
  readonly suggestedLabels: readonly string[];
}

export type AnswerOutcome =
  | { readonly ok: true; readonly classification: Classification }
  | { readonly ok: false; readonly failures: readonly Failure[] };

const MEMBERS: readonly string[] = ['category', 'priority', 'confidence', 'reason', 'suggestedLabels'];

const SHAPE_RULE = 'must be a JSON object';

const REQUIRED_RULE = 'is required';

export const UNKNOWN_MEMBER_RULE = 'is not an allowed member';

const CATEGORY_RULE = 'must be one of the permitted category values';

const PRIORITY_RULE = 'must be one of the permitted priority values';

const CONFIDENCE_RULE = 'must be a number between 0 and 1';

const REASON_RULE = 'must be a string of 1 to 500 characters';

const LABELS_RULE = 'must be an array of at most 5 strings of at most 40 characters';

const MAX_REASON_LENGTH = 500;

const MAX_LABELS = 5;

const MAX_LABEL_LENGTH = 40;

const UNCERTAIN_CATEGORY = 'other';

const UNCERTAIN_CONFIDENCE = 0.5;

export function validateClassification(value: unknown, permitted: PermittedValues): readonly Failure[] {
  if (!isPlainObject(value)) {
    return [{ field: 'response', rule: SHAPE_RULE, value: describeType(value) }];
  }

  const failures: Failure[] = [];
  const category = value['category'];
  const priority = value['priority'];
  const confidence = value['confidence'];
  const reason = value['reason'];
  const labels = value['suggestedLabels'];

  if (category === undefined) {
    failures.push({ field: 'category', rule: REQUIRED_RULE, value: 'missing' });
  } else if (typeof category !== 'string') {
    failures.push({ field: 'category', rule: CATEGORY_RULE, value: describeType(category) });
  } else if (!permitted.categories.includes(category)) {
    failures.push({ field: 'category', rule: CATEGORY_RULE, value: describeValue(category) });
  }

  if (priority === undefined) {
    failures.push({ field: 'priority', rule: REQUIRED_RULE, value: 'missing' });
  } else if (typeof priority !== 'string') {
    failures.push({ field: 'priority', rule: PRIORITY_RULE, value: describeType(priority) });
  } else if (!permitted.priorities.includes(priority)) {
    failures.push({ field: 'priority', rule: PRIORITY_RULE, value: describeValue(priority) });
  }

  if (confidence === undefined) {
    failures.push({ field: 'confidence', rule: REQUIRED_RULE, value: 'missing' });
  } else if (typeof confidence !== 'number') {
    failures.push({ field: 'confidence', rule: CONFIDENCE_RULE, value: describeType(confidence) });
  } else if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    failures.push({ field: 'confidence', rule: CONFIDENCE_RULE, value: describeValue(confidence) });
  }

  if (reason === undefined) {
    failures.push({ field: 'reason', rule: REQUIRED_RULE, value: 'missing' });
  } else if (typeof reason !== 'string') {
    failures.push({ field: 'reason', rule: REASON_RULE, value: describeType(reason) });
  } else if (reason.length < 1 || reason.length > MAX_REASON_LENGTH) {
    failures.push({ field: 'reason', rule: REASON_RULE, value: describeValue(reason) });
  }

  if (labels === undefined) {
    failures.push({ field: 'suggestedLabels', rule: REQUIRED_RULE, value: 'missing' });
  } else if (!isArray(labels)) {
    failures.push({ field: 'suggestedLabels', rule: LABELS_RULE, value: describeType(labels) });
  } else if (labels.length > MAX_LABELS) {
    failures.push({ field: 'suggestedLabels', rule: LABELS_RULE, value: describeValue(labels) });
  } else {
    const broken = labels.find((label) => typeof label !== 'string' || label.length > MAX_LABEL_LENGTH);
    if (broken !== undefined) {
      const described = typeof broken === 'string' ? describeValue(broken) : describeType(broken);
      failures.push({ field: 'suggestedLabels', rule: LABELS_RULE, value: described });
    }
  }

  for (const member of Object.keys(value)) {
    if (!MEMBERS.includes(member)) {
      failures.push({ field: member, rule: UNKNOWN_MEMBER_RULE, value: describeValue(value[member]) });
    }
  }

  return failures;
}

export function normaliseConfidence(confidence: number): number {
  const clamped = Math.min(1, Math.max(0, confidence));

  return Math.round(clamped * 1000) / 1000;
}

export function normaliseClassification(value: unknown): Classification {
  const record = isPlainObject(value) ? value : {};
  const category = record['category'];
  const priority = record['priority'];
  const confidence = record['confidence'];
  const reason = record['reason'];
  const labels = record['suggestedLabels'];

  return {
    category: typeof category === 'string' ? category : '',
    priority: typeof priority === 'string' ? priority : '',
    confidence: typeof confidence === 'number' ? normaliseConfidence(confidence) : 0,
    reason: typeof reason === 'string' ? reason : '',
    suggestedLabels: isArray(labels) ? labels.filter((label): label is string => typeof label === 'string') : [],
  };
}

function expressUncertainty(classification: Classification, permitted: PermittedValues): Classification {
  if (classification.confidence >= UNCERTAIN_CONFIDENCE) {
    return classification;
  }

  if (!permitted.categories.includes(UNCERTAIN_CATEGORY)) {
    return classification;
  }

  return { ...classification, category: UNCERTAIN_CATEGORY };
}

export function readClassification(answer: unknown, permitted: PermittedValues): AnswerOutcome {
  const parsed = parseAnswer(answer);
  if (!parsed.ok) {
    return { ok: false, failures: parsed.failures };
  }

  const failures = validateClassification(parsed.value, permitted);
  if (failures.length > 0) {
    return { ok: false, failures };
  }

  return { ok: true, classification: expressUncertainty(normaliseClassification(parsed.value), permitted) };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}
