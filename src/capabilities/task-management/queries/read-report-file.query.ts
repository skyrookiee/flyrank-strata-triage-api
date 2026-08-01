import { Query } from '@nestjs/cqrs';
import type { Report } from '../reporting/report';

export interface ReportFile {
  readonly report: Report;
  readonly path: string;
                                                                                
  readonly byteSize: number;
}

export class ReadReportFileQuery extends Query<ReportFile> {
  constructor(
    public readonly ownerId: string,
    public readonly reportId: string,
  ) {
    super();
  }
}
