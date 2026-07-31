import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { toUsageTotals } from './usage-totals';
import { UsageStore } from './usage-store';
import { resolveWindow } from './usage-window';
import { UsageQuery } from './usage.query';
import type { UsageRecord } from './usage.query';

@QueryHandler(UsageQuery)
export class UsageHandler implements IQueryHandler<UsageQuery, UsageRecord> {
  constructor(private readonly usage: UsageStore) {}

  async execute(query: UsageQuery): Promise<UsageRecord> {
    const window = resolveWindow(query.bounds, new Date());
    const kinds = await this.usage.usage(query.ownerId, window.from, window.to);

    return {
      totals: toUsageTotals(kinds.combined),
      kinds: {
        classifications: toUsageTotals(kinds.classifications),
        decisions: toUsageTotals(kinds.decisions),
      },
      window,
    };
  }
}
