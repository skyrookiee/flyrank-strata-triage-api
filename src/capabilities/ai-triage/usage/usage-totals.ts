import type { UsageCounts } from '../attempts/attempt-mapping';

export interface UsageTotals extends UsageCounts {
  readonly repairRate: number;
  readonly inputTokensPerThousand: number;
  readonly outputTokensPerThousand: number;
  readonly totalTokensPerThousand: number;
}

export function tokensPerThousand(tokens: number, requests: number): number {
  if (requests === 0) {
    return 0;
  }

  return Math.round((tokens / requests) * 1000);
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
    ...counts,
    repairRate: repairRate(counts.succeeded, counts.repaired),
    inputTokensPerThousand: tokensPerThousand(counts.inputTokens, counts.attempts),
    outputTokensPerThousand: tokensPerThousand(counts.outputTokens, counts.attempts),
    totalTokensPerThousand: tokensPerThousand(counts.inputTokens + counts.outputTokens, counts.attempts),
  };
}
