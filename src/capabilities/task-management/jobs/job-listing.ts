import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';
import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, MAXIMUM_PAGE_SIZE, aNumber } from '../../service-runtime/parameters';
import type { JobState } from './job';

export interface JobListing {
  readonly state: JobState | null;
  readonly page: number;
  readonly pageSize: number;
}

export const JOB_LISTING_PARAMETERS = ['state', 'page', 'pageSize'] as const;

export const JOB_STATES: readonly JobState[] = ['pending', 'running', 'done', 'failed'];

   
                                        
  
                                                                          
                                                                         
                          
   
export function parseJobListing(query: unknown): JobListing {
  if (!isPlainObject(query)) {
    throw new ValidationFailedError([{ field: 'query', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const name of Object.keys(query)) {
    if (!isOneOf(name, JOB_LISTING_PARAMETERS)) {
      problems.push({ field: name, message: 'is not a supported parameter' });
    }
  }

  const stateValue = query['state'];
  let state: JobState | null = null;

  if (stateValue !== undefined) {
    if (typeof stateValue !== 'string' || !JOB_STATES.includes(stateValue as JobState)) {
      problems.push({ field: 'state', message: `must be one of ${JOB_STATES.join(', ')}` });
    } else {
      state = stateValue as JobState;
    }
  }

  const page = aNumber(query, 'page', 1, null, problems) ?? DEFAULT_PAGE;
  const pageSize = aNumber(query, 'pageSize', 1, MAXIMUM_PAGE_SIZE, problems) ?? DEFAULT_PAGE_SIZE;

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { state, page, pageSize };
}
