import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { ReportRepository } from '../reporting/report.repository';
import type { ReportPage } from '../reporting/report.repository';
import { ListReportsQuery } from './list-reports.query';

@QueryHandler(ListReportsQuery)
export class ListReportsHandler implements IQueryHandler<ListReportsQuery, ReportPage> {
  constructor(private readonly reports: ReportRepository) {}

  execute(query: ListReportsQuery): Promise<ReportPage> {
    return this.reports.list(query.ownerId, query.listing);
  }
}
