import { Query } from '@nestjs/cqrs';

export interface ReportExport {
  readonly csv: string;
  readonly name: string;
}

export class ReadReportExportQuery extends Query<ReportExport> {
  constructor(
    public readonly ownerId: string,
    public readonly reportId: string,
  ) {
    super();
  }
}
