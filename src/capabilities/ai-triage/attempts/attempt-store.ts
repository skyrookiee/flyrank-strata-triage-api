import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { ClassificationOutcome } from '../classification/classification-outcome';
import { toAttempt, toAttemptValues, toUsageCounts } from './attempt-mapping';
import type { AttemptRow, ClassificationAttempt, UsageCounts, UsageRow } from './attempt-mapping';
import {
  buildAttemptHistoryStatement,
  buildAttemptInsertStatement,
  buildUsageAggregateStatement,
} from './attempt-statements';

export type { ClassificationAttempt };

@Injectable()
export class AttemptStore {
  constructor(private readonly dataSource: DataSource) {}

  async record(
    taskId: string,
    outcome: ClassificationOutcome,
    manager?: EntityManager,
  ): Promise<ClassificationAttempt> {
    const statement = buildAttemptInsertStatement(taskId, toAttemptValues(outcome));
    const rows =
      manager === undefined
        ? await this.dataSource.query<AttemptRow[]>(statement.sql, statement.parameters)
        : await manager.query<AttemptRow[]>(statement.sql, statement.parameters);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the recorded attempt');
    }

    return toAttempt(row);
  }

  async history(taskId: string): Promise<readonly ClassificationAttempt[]> {
    const statement = buildAttemptHistoryStatement(taskId);
    const rows = await this.dataSource.query<AttemptRow[]>(statement.sql, statement.parameters);

    return rows.map(toAttempt);
  }

  async usage(ownerId: string, from: Date, to: Date): Promise<UsageCounts> {
    const statement = buildUsageAggregateStatement(ownerId, from, to);
    const rows = await this.dataSource.query<UsageRow[]>(statement.sql, statement.parameters);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the usage aggregate');
    }

    return toUsageCounts(row);
  }
}
