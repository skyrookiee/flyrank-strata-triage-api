import { Query } from '@nestjs/cqrs';
import type { UsageBounds } from './usage-window';
import type { UsageTotals } from './usage-totals';
import type { UsageWindow } from './usage-window';

export interface UsageRecord {
  readonly totals: UsageTotals;
  readonly kinds: {
    readonly classifications: UsageTotals;
    readonly decisions: UsageTotals;
  };
  readonly window: UsageWindow;
}

export class UsageQuery extends Query<UsageRecord> {
  constructor(
    public readonly ownerId: string,
    public readonly bounds: UsageBounds,
  ) {
    super();
  }
}
