import type { UsageTotals } from './usage-totals';
import type { UsageWindow } from './usage-window';

export interface UsageKindsResponse {
  readonly classifications: UsageTotals;
  readonly decisions: UsageTotals;
}

export interface UsageResponse {
  readonly totals: UsageTotals;
  readonly kinds: UsageKindsResponse;
  readonly period: {
    readonly from: string;
    readonly to: string;
  };
}

export function toUsageResponse(totals: UsageTotals, kinds: UsageKindsResponse, window: UsageWindow): UsageResponse {
  return {
    totals,
    kinds,
    period: {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
    },
  };
}
