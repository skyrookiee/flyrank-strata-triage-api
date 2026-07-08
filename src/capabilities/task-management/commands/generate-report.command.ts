import { Command } from '@nestjs/cqrs';
import type { Report } from '../reporting/report';

export interface GenerateReportResult {
  readonly report: Report;
  readonly created: boolean;
}

export class GenerateReportCommand extends Command<GenerateReportResult> {
  constructor(
    public readonly ownerId: string,
    public readonly force: boolean,
  ) {
    super();
  }
}
