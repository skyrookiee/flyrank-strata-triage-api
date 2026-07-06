import type { FailureClass } from '../ai-triage/classification/classification-outcome';
import {
  AiInvalidOutputError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
} from '../service-runtime/errors/service-error';
import type { ServiceError } from '../service-runtime/errors/service-error';

export function retryAfterSeconds(waitMs: number | undefined): number {
  if (waitMs === undefined) {
    return 1;
  }

  return Math.max(1, Math.ceil(waitMs / 1000));
}

export function classificationFailure(failureClass: FailureClass, retryAfterMs?: number): ServiceError {
  switch (failureClass) {
    case 'timeout':
      return new AiProviderTimeoutError();
    case 'throttled':
      return new AiProviderUnavailableError(retryAfterSeconds(retryAfterMs));
    case 'unavailable':
    case 'credential_rejected':
      return new AiProviderUnavailableError();
    case 'invalid_output':
      return new AiInvalidOutputError();
  }
}
