import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { parseUsageWindow, resolveWindow } from '../../ai-triage/usage/usage-window';
import { ReportAggregateRepository } from './report-aggregate.repository';
import { ReportFileStore } from './report-file-store';
import { REPORT_RENDERER } from './report-renderer';
import type { ReportRenderer } from './report-renderer';
import type { ReportKind } from './report';
import type { Report } from './report';
import type { ReportData, StoredReport } from './report-data';
import { toReportData } from './report-data';
import { ReportRepository } from './report.repository';
import type { ReportRegistration } from './report.repository';

@Injectable()
export class ReportMaker {
  constructor(
    private readonly aggregates: ReportAggregateRepository,
    private readonly files: ReportFileStore,
    private readonly reports: ReportRepository,
    @Inject(REPORT_RENDERER) private readonly renderer: ReportRenderer,
  ) {}

  async read(ownerId: string): Promise<ReportData> {
    return toReportData(await this.readStored(ownerId));
  }

     
                                                   
    
                                                                         
                                                                           
                                                                          
                
     
  async findOfTheDay(ownerId: string, kind: ReportKind, day: string): Promise<Report | null> {
    return this.reports.findByDay(ownerId, kind, day);
  }

  async readStored(ownerId: string): Promise<StoredReport> {
    const now = new Date();
    const window = resolveWindow(parseUsageWindow({}), now);
    const row = await this.aggregates.aggregate(ownerId, window.from, window.to);

    return {
      row,
      generatedAt: now.toISOString(),
      periodFrom: window.from.toISOString(),
      periodTo: window.to.toISOString(),
    };
  }

  async draw(data: ReportData): Promise<DrawnDocument> {
    const id = randomUUID();
    const document = await this.renderer.render({ ...data, reportId: id });
    const filePath = await this.files.write(id, document);

    return {
      reportId: id,
      filePath,
      byteSize: document.byteLength,
      day: data.generatedAt.toISOString().slice(0, 10),
      generatedAt: data.generatedAt.toISOString(),
      periodFrom: data.periodFrom.toISOString(),
      periodTo: data.periodTo.toISOString(),
    };
  }

  async record(ownerId: string, kind: ReportKind, forced: boolean, drawn: DrawnDocument): Promise<ReportRegistration> {
    const registration = await this.reports.record({
      id: drawn.reportId,
      ownerId,
      kind,
      day: drawn.day,
      periodFrom: new Date(drawn.periodFrom),
      periodTo: new Date(drawn.periodTo),
      forced,
      filePath: drawn.filePath,
      byteSize: drawn.byteSize,
      state: 'ready',
      createdAt: new Date(drawn.generatedAt),
    });

    if (!registration.created) {
      await this.files.remove(drawn.reportId);
    }

    return registration;
  }
}

export interface DrawnDocument {
  readonly reportId: string;
  readonly filePath: string;
  readonly byteSize: number;
  readonly day: string;
  readonly generatedAt: string;
  readonly periodFrom: string;
  readonly periodTo: string;
}
