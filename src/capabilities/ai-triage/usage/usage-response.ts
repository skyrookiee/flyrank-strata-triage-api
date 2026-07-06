import type { UsageTotals } from './usage-totals';
import type { UsageWindow } from './usage-window';

export interface UsageResponse {
  readonly totals: UsageTotals;
  readonly period: {
    readonly from: string;
    readonly to: string;
  };
}

export function toUsageResponse(totals: UsageTotals, window: UsageWindow): UsageResponse {
  return {
    totals,
    period: {
      from: window.from.toISOString(),
      to: window.to.toISOString(),
    },
  };
}
