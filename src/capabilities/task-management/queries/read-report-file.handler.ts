import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import {
  ReportFileMissingError,
  ReportNotFoundError,
  ReportNotReadyError,
} from '../../service-runtime/errors/service-error';
import { isReportIdentifier } from '../reporting/report-identifier';
import { ReportFileStore } from '../reporting/report-file-store';
import { ReportRepository } from '../reporting/report.repository';
import { ReadReportFileQuery } from './read-report-file.query';
import type { ReportFile } from './read-report-file.query';

@QueryHandler(ReadReportFileQuery)
export class ReadReportFileHandler implements IQueryHandler<ReadReportFileQuery, ReportFile> {
  constructor(
    private readonly reports: ReportRepository,
    private readonly files: ReportFileStore,
  ) {}

  async execute(query: ReadReportFileQuery): Promise<ReportFile> {
    if (!isReportIdentifier(query.reportId)) {
      throw new ReportNotFoundError();
    }

    const report = await this.reports.findById(query.ownerId, query.reportId);

    if (report === null) {
      throw new ReportNotFoundError();
    }

    if (report.state === 'pending') {
      throw new ReportNotReadyError();
    }

    if (!(await this.files.exists(report.id))) {
      throw new ReportFileMissingError();
    }

    return { report, path: this.files.pathFor(report.id), byteSize: await this.files.sizeOf(report.id) };
  }
}
