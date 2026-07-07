import type { ClassificationOutcome } from '../classification/classification-outcome';

export const ATTEMPT_STATUSES = ['success', 'repaired', 'failed'] as const;

export type AttemptStatus = (typeof ATTEMPT_STATUSES)[number];

export const ATTEMPT_COLUMNS =
  'id, task_id, status, category, priority, confidence, reason, suggested_labels, failure_reason, model, prompt_version, provider_request_id, input_tokens, output_tokens, duration_ms, repair_count, created_at';

export interface AttemptRow {
  readonly id: string;
  readonly task_id: string;
  readonly status: AttemptStatus;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: string | null;
  readonly reason: string | null;
  readonly suggested_labels: string[];
  readonly failure_reason: string | null;
  readonly model: string;
  readonly prompt_version: string;
  readonly provider_request_id: string | null;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly duration_ms: number | null;
  readonly repair_count: number;
  readonly created_at: Date;
}

export interface UsageCounts {
  readonly attempts: number;
  readonly succeeded: number;
  readonly repaired: number;
  readonly failed: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly avgDurationMs: number;
  readonly p95DurationMs: number;
}

export interface UsageRow {
  readonly attempts: number;
  readonly succeeded: number;
  readonly repaired: number;
  readonly failed: number;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly avg_duration_ms: number;
  readonly p95_duration_ms: number;
}

export function toUsageCounts(row: UsageRow): UsageCounts {
  return {
    attempts: row.attempts,
    succeeded: row.succeeded,
    repaired: row.repaired,
    failed: row.failed,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    avgDurationMs: row.avg_duration_ms,
    p95DurationMs: row.p95_duration_ms,
  };
}

export interface AttemptValues {
  readonly status: AttemptStatus;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly reason: string | null;
  readonly suggested_labels: readonly string[];
  readonly failure_reason: string | null;
  readonly model: string;
  readonly prompt_version: string;
  readonly provider_request_id: string | null;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly duration_ms: number;
  readonly repair_count: number;
}

export interface ClassificationAttempt {
  readonly id: string;
  readonly taskId: string;
  readonly status: AttemptStatus;
  readonly category: string | null;
  readonly priority: string | null;
  readonly confidence: number | null;
  readonly reason: string | null;
  readonly suggestedLabels: readonly string[];
  readonly failureReason: string | null;
  readonly model: string;
  readonly promptVersion: string;
  readonly providerRequestId: string | null;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
  readonly repairCount: number;
  readonly createdAt: Date;
}

export function toAttemptValues(outcome: ClassificationOutcome): AttemptValues {
  const measurements = {
    model: outcome.model,
    prompt_version: outcome.promptVersion,
    provider_request_id: outcome.providerRequestId ?? null,
    input_tokens: outcome.inputTokens ?? null,
    output_tokens: outcome.outputTokens ?? null,
    duration_ms: outcome.durationMs,
    repair_count: outcome.repairCount,
  };

  if (outcome.status === 'failed') {
    return {
      ...measurements,
      status: 'failed',
      category: null,
      priority: null,
      confidence: null,
      reason: null,
      suggested_labels: [],
      failure_reason: outcome.failureClass,
    };
  }

  return {
    ...measurements,
    status: outcome.status,
    category: outcome.result.category,
    priority: outcome.result.priority,
    confidence: outcome.result.confidence,
    reason: outcome.result.reason,
    suggested_labels: [...outcome.result.suggestedLabels],
    failure_reason: null,
  };
}

export function toAttempt(row: AttemptRow): ClassificationAttempt {
  return {
    id: row.id,
    taskId: row.task_id,
    status: row.status,
    category: row.category,
    priority: row.priority,
    confidence: row.confidence === null ? null : Number(row.confidence),
    reason: row.reason,
    suggestedLabels: row.suggested_labels,
    failureReason: row.failure_reason,
    model: row.model,
    promptVersion: row.prompt_version,
    providerRequestId: row.provider_request_id,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    durationMs: row.duration_ms,
    repairCount: row.repair_count,
    createdAt: row.created_at,
  };
}
