import { Query } from '@nestjs/cqrs';

export class ReadReportQuery extends Query<Buffer> {
  constructor(
    public readonly ownerId: string,
    public readonly reportId: string,
  ) {
    super();
  }
}
