import type { ErrorDetail } from '../../service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../service-runtime/errors/service-error';
import { isPlainObject } from '../../service-runtime/plain-object';
import { isOneOf } from '../../service-runtime/names';
import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, MAXIMUM_PAGE_SIZE, aNumber } from '../../service-runtime/parameters';
import type { ReportKind } from './report';

export interface ReportListing {
  readonly kind: ReportKind | null;
  readonly page: number;
  readonly pageSize: number;
}

export const REPORT_LISTING_PARAMETERS = ['kind', 'page', 'pageSize'] as const;

const KINDS: readonly ReportKind[] = ['usage'];

   
                                           
  
                                                                            
                                                                             
             
   
export function parseReportListing(query: unknown): ReportListing {
  if (!isPlainObject(query)) {
    throw new ValidationFailedError([{ field: 'query', message: 'must be an object' }]);
  }

  const problems: ErrorDetail[] = [];

  for (const name of Object.keys(query)) {
    if (!isOneOf(name, REPORT_LISTING_PARAMETERS)) {
      problems.push({ field: name, message: 'is not a supported parameter' });
    }
  }

  const kindValue = query['kind'];
  let kind: ReportKind | null = null;

  if (kindValue !== undefined) {
    if (typeof kindValue !== 'string' || !KINDS.includes(kindValue as ReportKind)) {
      problems.push({ field: 'kind', message: `must be one of ${KINDS.join(', ')}` });
    } else {
      kind = kindValue as ReportKind;
    }
  }

  const page = aNumber(query, 'page', 1, null, problems) ?? DEFAULT_PAGE;
  const pageSize = aNumber(query, 'pageSize', 1, MAXIMUM_PAGE_SIZE, problems) ?? DEFAULT_PAGE_SIZE;

  if (problems.length > 0) {
    throw new ValidationFailedError(problems);
  }

  return { kind, page, pageSize };
}
