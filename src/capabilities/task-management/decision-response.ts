import type { Decision } from '../ai-triage/decision/decision-validator';

export interface DecisionRecord {
  readonly decision: Decision;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly durationMs: number;
}

export interface DecisionResponse {
  readonly decision: Decision;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number;
}

export function toDecisionResponse(record: DecisionRecord): DecisionResponse {
  return {
    decision: record.decision,
    model: record.model,
    promptVersion: record.promptVersion,
    inputTokens: record.inputTokens ?? null,
    outputTokens: record.outputTokens ?? null,
    durationMs: record.durationMs,
  };
}
