import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { ReportNotFoundError } from '../../service-runtime/errors/service-error';
import { isReportIdentifier } from '../reporting/report-identifier';
import { ReportAggregateRepository } from '../reporting/report-aggregate.repository';
import { toCsv } from '../reporting/report-csv';
import { toReportAggregate } from '../reporting/report-data';
import { reportFileName } from '../reporting/report-file-name';
import { ReportRepository } from '../reporting/report.repository';
import { ReadReportExportQuery } from './read-report-export.query';
import type { ReportExport } from './read-report-export.query';

@QueryHandler(ReadReportExportQuery)
export class ReadReportExportHandler implements IQueryHandler<ReadReportExportQuery, ReportExport> {
  constructor(
    private readonly reports: ReportRepository,
    private readonly aggregates: ReportAggregateRepository,
  ) {}

     
                                                                    
    
                                                                       
                                                                             
                                                
     
  async execute(query: ReadReportExportQuery): Promise<ReportExport> {
    if (!isReportIdentifier(query.reportId)) {
      throw new ReportNotFoundError();
    }

    const report = await this.reports.findById(query.ownerId, query.reportId);

    if (report === null) {
      throw new ReportNotFoundError();
    }

    const aggregate = toReportAggregate(
      await this.aggregates.aggregate(report.ownerId, report.periodFrom, report.periodTo),
    );

    return {
      csv: toCsv(aggregate.entries),
      name: reportFileName(report).replace(/\.pdf$/, '.csv'),
    };
  }
}
