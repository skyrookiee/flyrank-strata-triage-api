import type { UsageRow } from '../../ai-triage/attempts/attempt-mapping';
import { toUsageCounts } from '../../ai-triage/attempts/attempt-mapping';
import type { UsageTotals } from '../../ai-triage/usage/usage-totals';
import { toUsageTotals } from '../../ai-triage/usage/usage-totals';

export interface ReportEntry {
  readonly id: string;
  readonly status: string;
  readonly category: string | null;
  readonly model: string;
  readonly createdAt: Date;
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number | null;
}

export interface ReportDay {
  readonly day: string;
  readonly attempts: number;
  readonly answered: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface ReportCategory {
  readonly category: string;
  readonly attempts: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface ReportAggregate {
  readonly totals: UsageTotals;
  readonly breakdown: readonly ReportDay[];
  readonly topCategories: readonly ReportCategory[];
  readonly entries: readonly ReportEntry[];
}

export interface ReportPeriod {
  readonly generatedAt: Date;
  readonly periodFrom: Date;
  readonly periodTo: Date;
}

export interface ReportData extends ReportPeriod {
  readonly reportId: string | null;
  readonly owner: string | null;
  readonly aggregate: ReportAggregate;
}

export interface StoredReport {
  readonly row: ReportAggregateRow;
  readonly generatedAt: string;
  readonly periodFrom: string;
  readonly periodTo: string;
}

export type ReportTotalsRow = UsageRow;

export interface ReportDayRow {
  readonly day: string;
  readonly attempts: number;
  readonly answered: number;
  readonly input_tokens: number;
  readonly output_tokens: number;
}

export interface ReportCategoryRow {
  readonly category: string;
  readonly attempts: number;
  readonly input_tokens: number;
  readonly output_tokens: number;
}

export interface ReportEntryRow {
  readonly id: string;
  readonly status: string;
  readonly category: string | null;
  readonly model: string;
  readonly created_at: string;
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly duration_ms: number | null;
}

export interface ReportAggregateRow {
  readonly totals: ReportTotalsRow;
  readonly breakdown: readonly ReportDayRow[];
  readonly top_categories: readonly ReportCategoryRow[];
  readonly entries: readonly ReportEntryRow[];
  readonly owner_email: string | null;
}

export function toReportAggregate(row: ReportAggregateRow): ReportAggregate {
  return {
    totals: toUsageTotals(toUsageCounts(row.totals)),
    breakdown: row.breakdown.map((day) => ({
      day: day.day,
      attempts: day.attempts,
      answered: day.answered,
      inputTokens: day.input_tokens,
      outputTokens: day.output_tokens,
    })),
    topCategories: row.top_categories.map((category) => ({
      category: category.category,
      attempts: category.attempts,
      inputTokens: category.input_tokens,
      outputTokens: category.output_tokens,
    })),
    entries: row.entries.map((entry) => ({
      id: entry.id,
      status: entry.status,
      category: entry.category,
      model: entry.model,
      createdAt: toDate(entry.created_at),
      inputTokens: entry.input_tokens,
      outputTokens: entry.output_tokens,
      durationMs: entry.duration_ms,
    })),
  };
}

export function toReportData(stored: StoredReport): ReportData {
  return {
    generatedAt: new Date(stored.generatedAt),
    periodFrom: new Date(stored.periodFrom),
    periodTo: new Date(stored.periodTo),
    reportId: null,
    owner: stored.row.owner_email ?? null,
    aggregate: toReportAggregate(stored.row),
  };
}

export function fromStoredReport(value: unknown): StoredReport | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const stored = value as {
    row?: unknown;
    generatedAt?: unknown;
    periodFrom?: unknown;
    periodTo?: unknown;
  };

  if (typeof stored.row !== 'object' || stored.row === null || Array.isArray(stored.row)) {
    return null;
  }

  const row = stored.row as {
    totals?: unknown;
    breakdown?: unknown;
    top_categories?: unknown;
    entries?: unknown;
    owner_email?: unknown;
  };

  if (
    typeof row.totals !== 'object' ||
    row.totals === null ||
    !Array.isArray(row.breakdown) ||
    !Array.isArray(row.top_categories) ||
    !Array.isArray(row.entries)
  ) {
    return null;
  }

  const generatedAt = asMoment(stored.generatedAt);
  const periodFrom = asMoment(stored.periodFrom);
  const periodTo = asMoment(stored.periodTo);

  if (generatedAt === null || periodFrom === null || periodTo === null) {
    return null;
  }

  return {
    row: stored.row as ReportAggregateRow,
    generatedAt,
    periodFrom,
    periodTo,
  };
}

function asMoment(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  return Number.isNaN(new Date(value).getTime()) ? null : value;
}

function toDate(value: string): Date {
  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    throw new Error('the report aggregate returned a timestamp that is not a date');
  }

  return instant;
}
