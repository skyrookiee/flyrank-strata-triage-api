import type { FailureClass } from '../classification/classification-outcome';
import type { Decision } from './decision-validator';

export interface DecisionMetrics {
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly durationMs: number;
  readonly providerRequestId?: string;
}

export type DecisionOutcome =
  | (DecisionMetrics & { readonly status: 'success'; readonly decision: Decision })
  | (DecisionMetrics & {
      readonly status: 'failed';
      readonly failureClass: FailureClass;
      readonly retryAfterMs?: number;
    });
