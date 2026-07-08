import { Injectable } from '@nestjs/common';
import type { ReportData } from './report-data';
import { planReport } from './report-layout';
import { writePdfDocument } from './pdf-document';
import type { ReportRenderer } from './report-renderer';

@Injectable()
export class DeterministicReportRenderer implements ReportRenderer {
  render(report: ReportData): Promise<Buffer> {
    return Promise.resolve(writePdfDocument(planReport(report)));
  }
}
