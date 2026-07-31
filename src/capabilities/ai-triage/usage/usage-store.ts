import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { toUsageCounts } from '../attempts/attempt-mapping';
import type { UsageCounts } from '../attempts/attempt-mapping';
import { buildKindUsageStatement } from './usage-statements';
import type { UsageKindRow } from './usage-statements';

export interface UsageKinds {
  readonly classifications: UsageCounts;
  readonly decisions: UsageCounts;
  readonly combined: UsageCounts;
}

const EMPTY: UsageCounts = {
  attempts: 0,
  succeeded: 0,
  repaired: 0,
  failed: 0,
  inputTokens: 0,
  outputTokens: 0,
  avgDurationMs: 0,
  p95DurationMs: 0,
};

@Injectable()
export class UsageStore {
  constructor(private readonly dataSource: DataSource) {}

  async usage(ownerId: string, from: Date, to: Date): Promise<UsageKinds> {
    const statement = buildKindUsageStatement(ownerId, from, to);
    const rows = await this.dataSource.query<UsageKindRow[]>(statement.sql, statement.parameters);
    const of = (kind: UsageKindRow['kind']): UsageCounts => {
      const row = rows.find((candidate) => candidate.kind === kind);

      return row === undefined ? EMPTY : toUsageCounts(row);
    };

    return {
      classifications: of('classification'),
      decisions: of('decision'),
      combined: of('combined'),
    };
  }
}
