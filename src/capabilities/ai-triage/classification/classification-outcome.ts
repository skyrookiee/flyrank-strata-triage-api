import type { Classification } from '../response/classification-validator';
import type { ProviderMetrics } from '../provider/provider-call';

   
                                                  
  
                                                                             
                                                                         
                                                                             
  
                                                                             
                                                                             
                  
   
export const FAILURE_CLASSES = [
  'credential_rejected',
  'throttled',
  'unavailable',
  'timeout',
  'invalid_output',
] as const;

export type FailureClass = (typeof FAILURE_CLASSES)[number];

export interface ClassificationMetrics extends ProviderMetrics {
  readonly repairCount: 0 | 1;
}

export type ClassificationOutcome =
  | (ClassificationMetrics & { readonly status: 'success'; readonly result: Classification })
  | (ClassificationMetrics & { readonly status: 'repaired'; readonly result: Classification })
  | (ClassificationMetrics & {
      readonly status: 'failed';
      readonly failureClass: FailureClass;
      readonly retryAfterMs?: number;
      readonly brokenRules?: readonly string[];
                                                                            
      readonly rawOutput?: string;
    });
