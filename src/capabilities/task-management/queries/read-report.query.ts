import { Query } from '@nestjs/cqrs';
import type { Report } from '../reporting/report';

export class ReadReportQuery extends Query<Report> {
  constructor(
    public readonly ownerId: string,
    public readonly reportId: string,
  ) {
    super();
  }
}
