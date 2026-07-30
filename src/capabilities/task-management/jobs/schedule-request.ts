import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';
import { parseCron } from './cron';
import type { ScheduleDelivery } from './job-schedule';

export interface ScheduleRequest {
  readonly name: string;
  readonly intervalMinutes: number | null;
  readonly cron: string | null;
  readonly deliver: ScheduleDelivery;
}

export const SCHEDULE_MEMBERS = ['name', 'intervalMinutes', 'cron', 'deliver'] as const;

export const SCHEDULE_DELIVERIES: readonly ScheduleDelivery[] = ['none', 'email'];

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
  const cron = body['cron'];
  let intervalMinutes: number | null = null;
  let expression: string | null = null;

  if (interval === undefined && cron === undefined) {
    problems.push({
      field: 'intervalMinutes',
      message: 'must name the minutes between the fires or the clock they happen on',
    });
  }

  if (interval !== undefined && cron !== undefined) {
    problems.push({ field: 'cron', message: 'must not be named with intervalMinutes' });
  }

  if (interval !== undefined) {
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
    } else {
      intervalMinutes = interval;
    }
  }

  if (cron !== undefined) {
    const parsed = typeof cron === 'string' ? parseCron(cron) : null;

    if (parsed === null) {
      problems.push({
        field: 'cron',
        message: 'must be five fields: minute, hour, day of the month, month, day of the week',
      });
    } else {
      expression = parsed.text;
    }
  }

  const deliver = body['deliver'];
  let delivery: ScheduleDelivery = 'none';

  if (deliver !== undefined) {
    if (typeof deliver !== 'string' || !SCHEDULE_DELIVERIES.includes(deliver as ScheduleDelivery)) {
      problems.push({
        field: 'deliver',
        message: `must be one of: ${SCHEDULE_DELIVERIES.join(', ')}`,
      });
    } else {
      delivery = deliver as ScheduleDelivery;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { name: name as string, intervalMinutes, cron: expression, deliver: delivery };
}
