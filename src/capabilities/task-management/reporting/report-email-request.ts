import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';

export interface ReportEmailRequest {
  readonly to: string | null;
}

export const REPORT_EMAIL_MEMBERS = ['to'] as const;

const ADDRESS = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

   
                                     
  
                                                                           
                                                                         
                                            
   
export function validateReportEmailRequest(body: unknown): ReportEmailRequest {
  if (body === undefined || body === null) {
    return { to: null };
  }

  if (!isPlainObject(body)) {
    throw new ValidationFailedError([{ field: 'body', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const member of Object.keys(body)) {
    if (!isOneOf(member, REPORT_EMAIL_MEMBERS)) {
      problems.push({ field: member, message: 'is not a field of a report email request' });
    }
  }

  const to = body['to'];
  let address: string | null = null;

  if (to !== undefined) {
    if (typeof to !== 'string' || !ADDRESS.test(to)) {
      problems.push({ field: 'to', message: 'must be an email address' });
    } else {
      address = to;
    }
  }

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { to: address };
}
