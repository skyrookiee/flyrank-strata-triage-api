import { Injectable } from '@nestjs/common';
import type { ReportData } from '../../src/capabilities/task-management/reporting/report-data';
import { planReport } from '../../src/capabilities/task-management/reporting/report-layout';
import { writePdfDocument } from '../../src/capabilities/task-management/reporting/pdf-document';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';

@Injectable()
export class DeterministicReportRenderer implements ReportRenderer {
  render(report: ReportData): Promise<Buffer> {
    return Promise.resolve(writePdfDocument(planReport(report)));
  }
}
