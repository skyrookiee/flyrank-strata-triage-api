import { API_PREFIX } from '../../service-runtime/service-identity';
import type { Report } from './report';

export interface ReportResponseBody {
  readonly id: string;
  readonly kind: string;
  readonly day: string;
  readonly file: string;
  readonly generatedAt: string;
  readonly byteSize: number;
}

export function toReportResponse(report: Report): ReportResponseBody {
  return {
    id: report.id,
    kind: report.kind,
    day: report.day,
    file: `/${API_PREFIX}/reports/${report.id}/file`,
    generatedAt: report.createdAt.toISOString(),
    byteSize: report.byteSize,
  };
}
