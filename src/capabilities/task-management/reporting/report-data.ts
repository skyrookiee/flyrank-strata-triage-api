import { isReportKind } from './report-kind';
import type { ReportKind } from './report-kind';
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

export interface ReportTaskCounts {
  readonly tasks: number;
  readonly open: number;
  readonly inProgress: number;
                                                                          
  readonly inHand: number;
  readonly done: number;
  readonly finished: number;
  readonly highPriority: number;
  readonly classified: number;
  readonly withADueDate: number;
  readonly overdue: number;
  readonly archived: number;
}

export interface ReportRunCounts {
  readonly runs: number;
  readonly completed: number;
  readonly failed: number;
  readonly running: number;
  readonly averageDurationMs: number;
  readonly p95DurationMs: number;
}

export interface ReportFailingNode {
  readonly nodeId: string;
  readonly failures: number;
}

export interface ReportTaskDay {
  readonly day: string;
  readonly tasks: number;
}

export interface ReportLateTask {
  readonly title: string;
  readonly dueAt: Date;
  readonly lateByMs: number;
}

export interface ReportAggregate {
  readonly totals: UsageTotals;
  readonly previous: UsageTotals;
  readonly breakdown: readonly ReportDay[];
  readonly topCategories: readonly ReportCategory[];
  readonly entries: readonly ReportEntry[];
  readonly tasks: ReportTaskCounts;
  readonly runs: ReportRunCounts;
  readonly failingNodes: readonly ReportFailingNode[];
  readonly lateTasks: readonly ReportLateTask[];
  readonly taskDays: readonly ReportTaskDay[];
}

export interface ReportPeriod {
  readonly generatedAt: Date;
  readonly periodFrom: Date;
  readonly periodTo: Date;
}

export interface ReportData extends ReportPeriod {
  readonly kind: ReportKind;
  readonly reportId: string | null;
  readonly owner: string | null;
  readonly aggregate: ReportAggregate;
}

export interface StoredReport {
  readonly kind: ReportKind;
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

export interface ReportTaskCountsRow {
  readonly tasks: number;
  readonly open_tasks: number;
  readonly tasks_in_progress: number;
  readonly in_hand_tasks: number;
  readonly tasks_done: number;
  readonly high_priority: number;
  readonly classified_tasks: number;
  readonly tasks_with_a_due_date: number;
  readonly overdue_tasks: number;
  readonly archived_tasks: number;
}

export interface ReportRunCountsRow {
  readonly runs: number;
  readonly completed_runs: number;
  readonly failed_runs: number;
  readonly running_runs: number;
  readonly avg_run_ms: number;
  readonly p95_run_ms: number;
}

export interface ReportFailingNodeRow {
  readonly node_id: string;
  readonly failures: number;
}

export interface ReportTaskDayRow {
  readonly day: string;
  readonly tasks: number;
}

export interface ReportLateTaskRow {
  readonly title: string;
  readonly due_at: Date;
  readonly late_by_ms: number;
}

export interface ReportAggregateRow {
  readonly totals: ReportTotalsRow;
  readonly previous: ReportTotalsRow | null;
  readonly breakdown: readonly ReportDayRow[];
  readonly top_categories: readonly ReportCategoryRow[];
  readonly entries: readonly ReportEntryRow[];
  readonly owner_email: string | null;
  readonly tasks: ReportTaskCountsRow | null;
  readonly tasks_finished: { readonly tasks_finished: number } | null;
  readonly tasks_by_day: readonly ReportTaskDayRow[];
  readonly runs: ReportRunCountsRow | null;
  readonly failing_nodes: readonly ReportFailingNodeRow[];
  readonly late_tasks: readonly ReportLateTaskRow[];
}

export function toReportAggregate(row: ReportAggregateRow): ReportAggregate {
  return {
    totals: toUsageTotals(toUsageCounts(row.totals)),
    previous: toUsageTotals(toUsageCounts(row.previous ?? row.totals)),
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
    tasks: toTaskCounts(row.tasks, row.tasks_finished?.tasks_finished ?? 0),
    runs: toRunCounts(row.runs),
    failingNodes: (row.failing_nodes ?? []).map((node) => ({
      nodeId: node.node_id,
      failures: node.failures,
    })),
    taskDays: (row.tasks_by_day ?? []).map((day) => ({
      day: day.day,
      tasks: day.tasks,
    })),
    lateTasks: (row.late_tasks ?? []).map((task) => ({
      title: task.title,
      dueAt: new Date(task.due_at),
      lateByMs: Number(task.late_by_ms),
    })),
  };
}

export function toReportData(stored: StoredReport): ReportData {
  return {
    kind: stored.kind,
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
    kind?: unknown;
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
    kind: typeof stored.kind === 'string' && isReportKind(stored.kind) ? stored.kind : 'usage',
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

const NO_TASKS: ReportTaskCounts = {
  tasks: 0,
  open: 0,
  inProgress: 0,
  inHand: 0,
  done: 0,
  finished: 0,
  highPriority: 0,
  classified: 0,
  withADueDate: 0,
  overdue: 0,
  archived: 0,
};

const NO_RUNS: ReportRunCounts = {
  runs: 0,
  completed: 0,
  failed: 0,
  running: 0,
  averageDurationMs: 0,
  p95DurationMs: 0,
};

function toTaskCounts(row: ReportTaskCountsRow | null | undefined, finished: number): ReportTaskCounts {
  if (row === null || row === undefined) {
    return NO_TASKS;
  }

  return {
    tasks: row.tasks,
    open: row.open_tasks,
    inProgress: row.tasks_in_progress,
    inHand: row.in_hand_tasks ?? row.open_tasks + row.tasks_in_progress,
    done: row.tasks_done,
    finished,
    highPriority: row.high_priority,
    classified: row.classified_tasks,
    withADueDate: row.tasks_with_a_due_date,
    overdue: row.overdue_tasks,
    archived: row.archived_tasks,
  };
}

function toRunCounts(row: ReportRunCountsRow | null | undefined): ReportRunCounts {
  if (row === null || row === undefined) {
    return NO_RUNS;
  }

  return {
    runs: row.runs,
    completed: row.completed_runs,
    failed: row.failed_runs,
    running: row.running_runs,
    averageDurationMs: row.avg_run_ms,
    p95DurationMs: row.p95_run_ms,
  };
}

function toDate(value: string): Date {
  const instant = new Date(value);

  if (Number.isNaN(instant.getTime())) {
    throw new Error('the report aggregate returned a timestamp that is not a date');
  }

  return instant;
}
