import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';

export interface ScheduleRequest {
  readonly name: string;
  readonly intervalMinutes: number;
}

export const SCHEDULE_MEMBERS = ['name', 'intervalMinutes'] as const;

export const SCHEDULE_NAMES = ['report'] as const;

export const MAXIMUM_SCHEDULE_INTERVAL_MINUTES = 60 * 24 * 30;

   
                                    
  
                                                                         
                                                                    
   
export function validateScheduleRequest(body: unknown): ScheduleRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isOneOf(member, SCHEDULE_MEMBERS)) {
      problems.push({ field: member, message: 'is not a field of a schedule request' });
    }
  }

  const name = body['name'];

  if (name === undefined) {
    problems.push({ field: 'name', message: `must be one of ${SCHEDULE_NAMES.join(', ')}` });
  } else if (typeof name !== 'string' || !SCHEDULE_NAMES.includes(name as (typeof SCHEDULE_NAMES)[number])) {
    problems.push({ field: 'name', message: `must be one of ${SCHEDULE_NAMES.join(', ')}` });
  }

  const interval = body['intervalMinutes'];

  if (
    typeof interval !== 'number' ||
    !Number.isInteger(interval) ||
    interval < 1 ||
    interval > MAXIMUM_SCHEDULE_INTERVAL_MINUTES
  ) {
    problems.push({
      field: 'intervalMinutes',
      message: `must be a whole number of minutes between 1 and ${MAXIMUM_SCHEDULE_INTERVAL_MINUTES}`,
    });
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { name: name as string, intervalMinutes: interval as number };
}
