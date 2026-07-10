import type { Classification } from '../response/classification-validator';

   
                                                  
  
                                                                             
                                                                         
                                                                             
  
                                                                             
                                                                             
                  
   
export const FAILURE_CLASSES = [
  'credential_rejected',
  'throttled',
  'unavailable',
  'timeout',
  'invalid_output',
] as const;

export type FailureClass = (typeof FAILURE_CLASSES)[number];

export interface ClassificationMetrics {
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly durationMs: number;
  readonly repairCount: 0 | 1;
  readonly providerRequestId?: string;
}

export type ClassificationOutcome =
  | (ClassificationMetrics & { readonly status: 'success'; readonly result: Classification })
  | (ClassificationMetrics & { readonly status: 'repaired'; readonly result: Classification })
  | (ClassificationMetrics & {
      readonly status: 'failed';
      readonly failureClass: FailureClass;
      readonly retryAfterMs?: number;
      readonly brokenRules?: readonly string[];
    });
