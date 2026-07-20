import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { ReportNotFoundError } from '../../service-runtime/errors/service-error';
import { isReportIdentifier } from '../reporting/report-identifier';
import { ReportRepository } from '../reporting/report.repository';
import { ReadReportQuery } from './read-report.query';
import type { Report } from '../reporting/report';

@QueryHandler(ReadReportQuery)
export class ReadReportHandler implements IQueryHandler<ReadReportQuery, Report> {
  constructor(private readonly reports: ReportRepository) {}

  async execute(query: ReadReportQuery): Promise<Report> {
    if (!isReportIdentifier(query.reportId)) {
      throw new ReportNotFoundError();
    }

    const report = await this.reports.findById(query.ownerId, query.reportId);

    if (report === null) {
      throw new ReportNotFoundError();
    }

    return report;
  }
}
