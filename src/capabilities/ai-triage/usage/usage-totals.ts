import type { UsageCounts } from '../attempts/attempt-mapping';

export interface UsageTotals {
  readonly attempts: number;
  readonly succeeded: number;
  readonly repaired: number;
  readonly failed: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly avgDurationMs: number;
  readonly p95DurationMs: number;
  readonly repairRate: number;
}

export function repairRate(succeeded: number, repaired: number): number {
  const usable = succeeded + repaired;

  if (usable === 0) {
    return 0;
  }

  return Math.round((repaired / usable) * 100) / 100;
}

export function toUsageTotals(counts: UsageCounts): UsageTotals {
  return {
    attempts: counts.attempts,
    succeeded: counts.succeeded,
    repaired: counts.repaired,
    failed: counts.failed,
    inputTokens: counts.inputTokens,
    outputTokens: counts.outputTokens,
    avgDurationMs: counts.avgDurationMs,
    p95DurationMs: counts.p95DurationMs,
    repairRate: repairRate(counts.succeeded, counts.repaired),
  };
}
