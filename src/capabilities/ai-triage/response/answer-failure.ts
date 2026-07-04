export interface Failure {
  readonly field: string;
  readonly rule: string;
  readonly value: string;
}

const MAX_OFFENDING_TEXT = 80;

export function renderFailure(failure: Failure): string {
  return `- ${failure.field} ${failure.rule} — "${failure.value}"`;
}

export function describeType(value: unknown): string {
  if (value === undefined) {
    return 'missing';
  }
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  if (typeof value === 'object') {
    return 'object';
  }

  return typeof value;
}

export function describeValue(value: unknown): string {
  if (value === undefined) {
    return 'missing';
  }
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (typeof value === 'number') {
    return String(value);
  }
  if (typeof value === 'string') {
    const flattened = flatten(value);

    return value.length <= MAX_OFFENDING_TEXT ? flattened : `${value.length} characters`;
  }
  if (Array.isArray(value)) {
    return `${value.length} ${value.length === 1 ? 'item' : 'items'}`;
  }

  return 'object';
}

function flatten(text: string): string {
  return text.replace(/[\r\n\t]+/g, ' ');
}
