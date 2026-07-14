import type { ErrorDetail } from './errors/error-catalogue';

export const DEFAULT_PAGE = 1;

export const DEFAULT_PAGE_SIZE = 20;

export const MAXIMUM_PAGE_SIZE = 100;

const WHOLE_NUMBER = /^[+-]?\d+$/;

export function aSingleValue(
  query: Record<string, unknown>,
  name: string,
  problems: ErrorDetail[],
): string | undefined {
  const raw = query[name];

  if (raw === undefined) {
    return undefined;
  }

  if (typeof raw !== 'string') {
    problems.push({ field: name, message: 'must be a single value' });
    return undefined;
  }

  return raw;
}

function aWholeNumber(raw: string): number | null {
  if (!WHOLE_NUMBER.test(raw)) {
    return null;
  }

  const value = Number(raw);

  return Number.isSafeInteger(value) ? value : null;
}

export function aNumber(
  query: Record<string, unknown>,
  name: string,
  minimum: number,
  maximum: number | null,
  problems: ErrorDetail[],
): number | null {
  const raw = aSingleValue(query, name, problems);

  if (raw === undefined) {
    return null;
  }

  const number = aWholeNumber(raw);

  if (number === null) {
    problems.push({ field: name, message: 'must be a whole number' });
    return null;
  }

  if (number < minimum) {
    problems.push({ field: name, message: `must be at least ${minimum}` });
    return null;
  }

  if (maximum !== null && number > maximum) {
    problems.push({ field: name, message: `must be at most ${maximum}` });
    return null;
  }

  return number;
}
