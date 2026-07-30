import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';

export interface ReportPeriodRequest {
  readonly from: Date | null;
  readonly to: Date | null;
  readonly days: number | null;
}

export interface ReportPeriod {
  readonly from: Date;
  readonly to: Date;
}

export const REPORT_PERIOD_MEMBERS = ['from', 'to', 'days'] as const;

                                                                   
export const DEFAULT_REPORT_DAYS = 30;

export const MAXIMUM_REPORT_DAYS = 90;

const RFC_3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000;

   
                                                   
  
                                                                         
                                                                      
                                                                           
                                         
  
                                                                         
                                                                         
                                                                        
                                                                           
                                                                        
                                                                  
   
export function parseReportPeriod(body: unknown): ReportPeriodRequest {
  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];
  const from = aMoment(body, 'from', problems);
  const to = aMoment(body, 'to', problems);
  const days = aDays(body, problems);
  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { from, to, days };
}

   
                                
  
                                                                         
                                                                           
                                                                       
                                                                        
   
export function resolveReportPeriod(request: ReportPeriodRequest, now: Date): ReportPeriod {
  const to = request.to ?? endOfTheDay(now);
  const days = request.days === null ? null : new Date(to.getTime() - request.days * MILLISECONDS_PER_DAY);
  const thirty = new Date(to.getTime() - DEFAULT_REPORT_DAYS * MILLISECONDS_PER_DAY);

  let from = request.from ?? days ?? thirty;

  if (request.from !== null && days !== null && days.getTime() > request.from.getTime()) {
    from = days;
  }

  if (from.getTime() >= to.getTime()) {
    throw new ValidationFailedError([
      { field: 'from', message: 'must be strictly earlier than the upper bound of the period' },
    ]);
  }

  if (to.getTime() - from.getTime() > MAXIMUM_REPORT_DAYS * MILLISECONDS_PER_DAY) {
    throw new ValidationFailedError([
      { field: 'from', message: `must be at most ${MAXIMUM_REPORT_DAYS} days before the upper bound` },
    ]);
  }

  return { from, to };
}

function aMoment(body: Record<string, unknown>, name: string, problems: ErrorDetail[]): Date | null {
  const value = body[name];

  if (value === undefined) {
    return null;
  }

  if (typeof value !== 'string' || !RFC_3339.test(value)) {
    problems.push({ field: name, message: 'must be an RFC 3339 timestamp' });
    return null;
  }

  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    problems.push({ field: name, message: 'must be an RFC 3339 timestamp' });
    return null;
  }

  return instant;
}

   
                                        
  
                                                                           
                                                                            
                                   
   
function endOfTheDay(moment: Date): Date {
  const day = new Date(moment.getTime());

  day.setUTCHours(24, 0, 0, 0);

  return day;
}

function aDays(body: Record<string, unknown>, problems: ErrorDetail[]): number | null {
  const value = body['days'];

  if (value === undefined) {
    return null;
  }

  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > MAXIMUM_REPORT_DAYS) {
    problems.push({ field: 'days', message: `must be a whole number between 1 and ${MAXIMUM_REPORT_DAYS}` });
    return null;
  }

  return value;
}
