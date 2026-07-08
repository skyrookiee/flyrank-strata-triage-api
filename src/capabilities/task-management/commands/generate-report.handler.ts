import { randomUUID } from 'node:crypto';
import { Inject } from '@nestjs/common';
import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { parseUsageWindow, resolveWindow } from '../../ai-triage/usage/usage-window';
import { toReportData } from '../reporting/report-data';
import { ReportAggregateRepository } from '../reporting/report-aggregate.repository';
import { ReportFileStore } from '../reporting/report-file-store';
import { REPORT_RENDERER } from '../reporting/report-renderer';
import type { ReportRenderer } from '../reporting/report-renderer';
import { ReportRepository } from '../reporting/report.repository';
import { GenerateReportCommand } from './generate-report.command';
import type { GenerateReportResult } from './generate-report.command';

@CommandHandler(GenerateReportCommand)
export class GenerateReportHandler implements ICommandHandler<GenerateReportCommand, GenerateReportResult> {
  constructor(
    private readonly reports: ReportRepository,
    private readonly aggregates: ReportAggregateRepository,
    private readonly files: ReportFileStore,
    @Inject(REPORT_RENDERER) private readonly renderer: ReportRenderer,
  ) {}

  async execute(command: GenerateReportCommand): Promise<GenerateReportResult> {
    const now = new Date();
    const window = resolveWindow(parseUsageWindow({}), now);
    const id = randomUUID();

    const aggregate = await this.aggregates.aggregate(command.ownerId, window.from, window.to);
    const document = await this.renderer.render(
      toReportData(aggregate, { generatedAt: now, periodFrom: window.from, periodTo: window.to }),
    );
    const filePath = await this.files.write(id, document);

    const registration = await this.reports.record({
      id,
      ownerId: command.ownerId,
      kind: 'usage',
      day: now.toISOString().slice(0, 10),
      forced: command.force,
      filePath,
      byteSize: document.byteLength,
      state: 'ready',
      createdAt: now,
    });

    if (!registration.created) {
      await this.files.remove(id);

      return { report: registration.report, created: false };
    }

    return { report: registration.report, created: true };
  }
}
