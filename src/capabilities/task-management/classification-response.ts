import type { AttemptStatus } from '../ai-triage/attempts/attempt-mapping';
import type { ClassificationAttempt } from '../ai-triage/attempts/attempt-store';
import type { TaskCategory, TaskPriority } from './domain/task-values';
import type { TaskResponse } from './task-response';

export interface ClassificationResponse {
  readonly id: string;
  readonly category: TaskCategory | null;
  readonly priority: TaskPriority | null;
  readonly confidence: number | null;
  readonly reason: string | null;
  readonly suggestedLabels: readonly string[];
  readonly status: AttemptStatus;
  readonly failureReason: string | null;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
  readonly repairCount: number;
  readonly createdAt: string;
}

export interface ClassificationEnvelope {
  readonly classification: ClassificationResponse;
  readonly task: TaskResponse;
}

export interface ClassificationHistoryResponse {
  readonly items: readonly ClassificationResponse[];
  readonly total: number;
}

function toCategory(value: string | null): TaskCategory | null {
  return value === null ? null : (value as TaskCategory);
}

function toPriority(value: string | null): TaskPriority | null {
  return value === null ? null : (value as TaskPriority);
}

export function toClassificationResponse(attempt: ClassificationAttempt): ClassificationResponse {
  return {
    id: attempt.id,
    category: toCategory(attempt.category),
    priority: toPriority(attempt.priority),
    confidence: attempt.confidence,
    reason: attempt.reason,
    suggestedLabels: attempt.suggestedLabels,
    status: attempt.status,
    failureReason: attempt.failureReason,
    model: attempt.model,
    promptVersion: attempt.promptVersion,
    inputTokens: attempt.inputTokens,
    outputTokens: attempt.outputTokens,
    durationMs: attempt.durationMs,
    repairCount: attempt.repairCount,
    createdAt: attempt.createdAt.toISOString(),
  };
}

export function toClassificationHistoryResponse(
  attempts: readonly ClassificationAttempt[],
): ClassificationHistoryResponse {
  return {
    items: attempts.map(toClassificationResponse),
    total: attempts.length,
  };
}
