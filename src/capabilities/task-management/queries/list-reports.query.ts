import { Query } from '@nestjs/cqrs';
import type { ReportPage } from '../reporting/report.repository';
import type { ReportListing } from '../reporting/report-listing';

export class ListReportsQuery extends Query<ReportPage> {
  constructor(
    public readonly ownerId: string,
    public readonly listing: ReportListing,
  ) {
    super();
  }
}
