import { Command } from '@nestjs/cqrs';
import type { Report } from '../reporting/report';
import type { ReportKind } from '../reporting/report-kind';
import type { ReportPeriodRequest } from '../reporting/report-period';

export interface GenerateReportResult {
  readonly report: Report;
  readonly created: boolean;
  readonly pending: boolean;
}

export class GenerateReportCommand extends Command<GenerateReportResult> {
  constructor(
    public readonly ownerId: string,
    public readonly force: boolean,
    public readonly kind: ReportKind = 'usage',
    public readonly period: ReportPeriodRequest = { from: null, to: null, days: null },
    public readonly later: boolean = false,
  ) {
    super();
  }
}
