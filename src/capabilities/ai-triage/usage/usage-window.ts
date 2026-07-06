import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';

export interface UsageWindow {
  readonly from: Date;
  readonly to: Date;
}

export interface UsageBounds {
  readonly from?: Date;
  readonly to?: Date;
}

const WINDOW_PARAMETERS = ['from', 'to'] as const;

const DEFAULT_WINDOW_DAYS = 30;

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

const RFC_3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseUsageWindow(query: unknown): UsageBounds {
  if (!isPlainObject(query)) {
    throw new ValidationFailedError([{ field: 'query', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const name of Object.keys(query)) {
    if (!(WINDOW_PARAMETERS as readonly string[]).includes(name)) {
      problems.push({ field: name, message: 'is not a supported parameter' });
    }
  }

  const from = aBound(query, 'from', problems);
  const to = aBound(query, 'to', problems);

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
}

export function resolveWindow(bounds: UsageBounds, now: Date): UsageWindow {
  const to = bounds.to ?? now;
  const from = bounds.from ?? new Date(now.getTime() - DEFAULT_WINDOW_DAYS * MILLISECONDS_PER_DAY);

  if (from.getTime() >= to.getTime()) {
    throw new ValidationFailedError([
      { field: 'from', message: 'must be strictly earlier than the upper bound of the window' },
    ]);
  }

  return { from, to };
}

function aBound(query: Record<string, unknown>, name: 'from' | 'to', problems: ErrorDetail[]): Date | undefined {
  const value = query[name];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string' || !RFC_3339.test(value)) {
    problems.push({ field: name, message: 'must be an RFC 3339 timestamp' });
    return undefined;
  }

  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    problems.push({ field: name, message: 'must be an RFC 3339 timestamp' });
    return undefined;
  }

  return instant;
}
