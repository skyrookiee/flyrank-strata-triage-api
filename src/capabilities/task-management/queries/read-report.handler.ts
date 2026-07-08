import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { ReportNotFoundError } from '../../service-runtime/errors/service-error';
import { isReportIdentifier } from '../reporting/report-identifier';
import { ReportFileStore } from '../reporting/report-file-store';
import { ReportRepository } from '../reporting/report.repository';
import { ReadReportQuery } from './read-report.query';

@QueryHandler(ReadReportQuery)
export class ReadReportHandler implements IQueryHandler<ReadReportQuery, Buffer> {
  constructor(
    private readonly reports: ReportRepository,
    private readonly files: ReportFileStore,
  ) {}

  async execute(query: ReadReportQuery): Promise<Buffer> {
    if (!isReportIdentifier(query.reportId)) {
      throw new ReportNotFoundError();
    }

    const report = await this.reports.findById(query.ownerId, query.reportId);

    if (report === null) {
      throw new ReportNotFoundError();
    }

    return this.files.read(report.id);
  }
}
