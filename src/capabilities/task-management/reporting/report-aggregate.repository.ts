import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ReportAggregate, ReportAggregateRow } from './report-data';
import { toReportAggregate } from './report-data';
import { buildReportAggregateStatement } from './report-statements';

@Injectable()
export class ReportAggregateRepository {
  constructor(private readonly dataSource: DataSource) {}

  async aggregate(ownerId: string, from: Date, to: Date): Promise<ReportAggregate> {
    const statement = buildReportAggregateStatement(ownerId, from, to);
    const rows = await this.dataSource.query<ReportAggregateRow[]>(statement.sql, statement.parameters);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the report aggregate');
    }

    return toReportAggregate(row);
  }
}
