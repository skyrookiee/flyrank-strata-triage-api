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
  readonly aggregate: ReportAggregate;
}

export type ReportTotalsRow = UsageRow;

export interface ReportDayRow {
  readonly day: string;
  readonly attempts: number;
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
}

export function toReportAggregate(row: ReportAggregateRow): ReportAggregate {
  return {
    totals: toUsageTotals(toUsageCounts(row.totals)),
    breakdown: row.breakdown.map((day) => ({
      day: day.day,
      attempts: day.attempts,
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

export function toReportData(aggregate: ReportAggregate, period: ReportPeriod): ReportData {
  return { ...period, aggregate };
}

function toDate(value: string): Date {
  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    throw new Error('the report aggregate returned a timestamp that is not a date');
  }

  return instant;
}
