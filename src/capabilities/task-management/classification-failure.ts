import type { FailureClass } from '../ai-triage/classification/classification-outcome';
import {
  AiInvalidOutputError,
  AiProviderTimeoutError,
  AiProviderUnavailableError,
} from '../service-runtime/errors/service-error';
import type { ServiceError } from '../service-runtime/errors/service-error';
import { retryAfterSeconds } from '../service-runtime/limits/retry-after';
import { CODE_OF_FAILURE_CLASS } from './domain/workflow-run';

export function classificationFailure(failureClass: FailureClass, retryAfterMs?: number): ServiceError {
  switch (CODE_OF_FAILURE_CLASS[failureClass]) {
    case 'ai_provider_timeout':
      return new AiProviderTimeoutError();
    case 'ai_provider_unavailable':
      return failureClass === 'throttled'
        ? new AiProviderUnavailableError(retryAfterSeconds(retryAfterMs))
        : new AiProviderUnavailableError();
    case 'ai_invalid_output':
      return new AiInvalidOutputError();
  }
}
