import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { AttemptStore } from '../attempts/attempt-store';
import { toUsageTotals } from './usage-totals';
import { resolveWindow } from './usage-window';
import { UsageQuery } from './usage.query';
import type { UsageRecord } from './usage.query';

@QueryHandler(UsageQuery)
export class UsageHandler implements IQueryHandler<UsageQuery, UsageRecord> {
  constructor(private readonly attempts: AttemptStore) {}

  async execute(query: UsageQuery): Promise<UsageRecord> {
    const window = resolveWindow(query.bounds, new Date());
    const counts = await this.attempts.usage(query.ownerId, window.from, window.to);

    return { totals: toUsageTotals(counts), window };
  }
}
