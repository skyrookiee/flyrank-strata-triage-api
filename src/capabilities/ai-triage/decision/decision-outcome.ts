import type { FailureClass } from '../classification/classification-outcome';
import type { ProviderMetrics } from '../provider/provider-call';
import type { Decision } from './decision-validator';

export type DecisionMetrics = ProviderMetrics;

export type DecisionOutcome =
  | (DecisionMetrics & { readonly status: 'success'; readonly decision: Decision })
  | (DecisionMetrics & {
      readonly status: 'failed';
      readonly failureClass: FailureClass;
      readonly retryAfterMs?: number;
      readonly rawOutput?: string;
    });
