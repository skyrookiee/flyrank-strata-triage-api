import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { MetricsService } from '../../service-runtime/metrics/metrics.service';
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
import { reportParamsHash } from './report-params';
import type { ReportPeriod } from './report-period';

@Injectable()
export class ReportMaker {
  constructor(
    private readonly aggregates: ReportAggregateRepository,
    private readonly files: ReportFileStore,
    private readonly reports: ReportRepository,
    @Inject(REPORT_RENDERER) private readonly renderer: ReportRenderer,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
    private readonly metrics: MetricsService,
  ) {}

  async read(ownerId: string, kind: ReportKind, period: ReportPeriod): Promise<ReportData> {
    return toReportData(await this.readStored(ownerId, kind, period));
  }

     
                                                     
    
                                                                             
                                                                        
                                                                          
                
     
  async findOfTheShape(ownerId: string, kind: ReportKind, day: string, period: ReportPeriod): Promise<Report | null> {
    return this.reports.findByDay(ownerId, kind, day, reportParamsHash(kind, period.from, period.to));
  }

  async readStored(ownerId: string, kind: ReportKind, period: ReportPeriod): Promise<StoredReport> {
    const now = new Date();
    const row = await this.aggregates.aggregate(ownerId, period.from, period.to);

    return {
      kind,
      row,
      generatedAt: now.toISOString(),
      periodFrom: period.from.toISOString(),
      periodTo: period.to.toISOString(),
    };
  }

  async draw(data: ReportData, knownId?: string): Promise<DrawnDocument> {
    const id = knownId ?? randomUUID();
    const startedAt = Date.now();
    const document = await this.renderer.render({ ...data, reportId: id });
    const filePath = await this.files.write(id, document);

    this.metrics.count('strata_reports_drawn_total', 'The reports the service drew.', { kind: data.kind });
    this.metrics.gauge(
      'strata_report_draw_milliseconds',
      'How long the last report took to draw.',
      Date.now() - startedAt,
    );

    return {
      reportId: id,
      filePath,
      byteSize: document.byteLength,
      day: data.generatedAt.toISOString().slice(0, 10),
      generatedAt: data.generatedAt.toISOString(),
      periodFrom: data.periodFrom.toISOString(),
      periodTo: data.periodTo.toISOString(),
      paramsHash: reportParamsHash(data.kind, data.periodFrom, data.periodTo),
    };
  }

     
                                                     
    
                                                                          
                                                                             
                                                                    
     
  async admit(ownerId: string, kind: ReportKind, forced: boolean, data: ReportData): Promise<Report> {
    const id = randomUUID();
    const createdAt = new Date(data.generatedAt);
    const periodFrom = new Date(data.periodFrom);
    const periodTo = new Date(data.periodTo);

    const registration = await this.reports.record({
      id,
      ownerId,
      kind,
      day: data.generatedAt.toISOString().slice(0, 10),
      periodFrom,
      periodTo,
      expiresAt: new Date(createdAt.getTime() + this.configuration.reporting.retentionDays * 24 * 60 * 60 * 1000),
      paramsHash: reportParamsHash(kind, periodFrom, periodTo),
      forced,
      filePath: '',
      byteSize: 0,
      state: 'pending',
      failureReason: null,
      createdAt,
    });

    return registration.report;
  }

     
                                                                     
    
                                                                        
                                                                            
     
  async admittedStored(ownerId: string, reportId: string): Promise<StoredReport | null> {
    const report = await this.reports.findById(ownerId, reportId);

    if (report === null) {
      return null;
    }

    const now = new Date();
    const row = await this.aggregates.aggregate(ownerId, report.periodFrom, report.periodTo);

    return {
      kind: report.kind,
      row,
      generatedAt: now.toISOString(),
      periodFrom: report.periodFrom.toISOString(),
      periodTo: report.periodTo.toISOString(),
    };
  }

  async complete(reportId: string, drawn: DrawnDocument): Promise<void> {
    await this.reports.markReady(reportId, drawn.filePath, drawn.byteSize);
  }

     
                                                                                
     
  async fail(reportId: string, reason: string): Promise<void> {
    await this.reports.markFailed(reportId, reason);
  }

  async record(ownerId: string, kind: ReportKind, forced: boolean, drawn: DrawnDocument): Promise<ReportRegistration> {
    const createdAt = new Date(drawn.generatedAt);
    const registration = await this.reports.record({
      id: drawn.reportId,
      ownerId,
      kind,
      day: drawn.day,
      periodFrom: new Date(drawn.periodFrom),
      periodTo: new Date(drawn.periodTo),
      expiresAt: new Date(createdAt.getTime() + this.configuration.reporting.retentionDays * 24 * 60 * 60 * 1000),
      paramsHash: drawn.paramsHash,
      forced,
      filePath: drawn.filePath,
      byteSize: drawn.byteSize,
      state: 'ready',
      failureReason: null,
      createdAt,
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
  readonly paramsHash: string;
}
