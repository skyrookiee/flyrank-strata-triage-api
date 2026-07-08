import type { ReportData } from './report-data';

export interface ReportRenderer {
  render(report: ReportData): Promise<Buffer>;
}

export const REPORT_RENDERER = Symbol('REPORT_RENDERER');
