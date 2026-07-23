import { Command } from '@nestjs/cqrs';

export interface EmailReportResult {
  readonly reportId: string;
  readonly to: string;
}

export class EmailReportCommand extends Command<EmailReportResult> {
  constructor(
    public readonly ownerId: string,
    public readonly reportId: string,
    public readonly to: string,
    public readonly link: string,
  ) {
    super();
  }
}
