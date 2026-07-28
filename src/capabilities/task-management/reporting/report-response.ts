import { API_PREFIX } from '../../service-runtime/service-identity';
import type { Report } from './report';
import type { ReportPage } from './report.repository';

export interface ReportPeriodResponse {
  readonly from: string;
  readonly to: string;
}

export interface ReportResponseBody {
  readonly id: string;
  readonly kind: string;
  readonly day: string;
  readonly period: ReportPeriodResponse;
  readonly file: string;
  readonly generatedAt: string;
  readonly byteSize: number;
  readonly state: string;
  readonly expiresAt: string;
                                                                         
  readonly failureReason: string | null;
}

export function toReportResponse(report: Report): ReportResponseBody {
  return {
    id: report.id,
    kind: report.kind,
    day: report.day,
    period: {
      from: report.periodFrom.toISOString(),
      to: report.periodTo.toISOString(),
    },
    file: `/${API_PREFIX}/reports/${report.id}/file`,
    generatedAt: report.createdAt.toISOString(),
    byteSize: report.byteSize,
    state: report.state,
    expiresAt: report.expiresAt.toISOString(),
    failureReason: report.failureReason,
  };
}

export interface ReportPageResponse {
  readonly items: readonly ReportResponseBody[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

export function toReportPageResponse(page: ReportPage): ReportPageResponse {
  return {
    items: page.items.map(toReportResponse),
    page: page.page,
    pageSize: page.pageSize,
    total: page.total,
    totalPages: page.totalPages,
  };
}
