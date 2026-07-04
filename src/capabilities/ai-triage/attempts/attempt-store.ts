import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { ClassificationOutcome } from '../classification/classification-outcome';
import { toAttempt, toAttemptValues } from './attempt-mapping';
import type { AttemptRow, ClassificationAttempt } from './attempt-mapping';
import { buildAttemptHistoryStatement, buildAttemptInsertStatement } from './attempt-statements';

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
}
