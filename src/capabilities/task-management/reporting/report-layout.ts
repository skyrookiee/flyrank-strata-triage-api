import type { ReportData, ReportEntry } from './report-data';

export const PAGE = {
  width: 595.28,
  height: 841.89,
  marginTop: 48,
  marginBottom: 48,
  marginLeft: 40,
  marginRight: 40,
} as const;

export const REPORT_TITLE = 'Strata activity report';

export const TITLE_SIZE = 16;
export const HEADING_SIZE = 10;
export const TEXT_SIZE = 9;
export const TABLE_SIZE = 8;

export const TITLE_HEIGHT = 22;
export const HEADING_HEIGHT = 16;
export const TEXT_HEIGHT = 12;
export const ROW_HEIGHT = 12;

export const BASELINE_OFFSET = 3;

export interface ReportColumn {
  readonly label: string;
  readonly width: number;
}

export const DAY_COLUMNS: readonly ReportColumn[] = [
  { label: 'Day', width: 80 },
  { label: 'Attempts', width: 60 },
  { label: 'In', width: 70 },
  { label: 'Out', width: 70 },
];

export const CATEGORY_COLUMNS: readonly ReportColumn[] = [
  { label: 'Category', width: 140 },
  { label: 'Attempts', width: 60 },
  { label: 'In', width: 70 },
  { label: 'Out', width: 70 },
];

export const ENTRY_COLUMNS: readonly ReportColumn[] = [
  { label: 'Ref', width: 56 },
  { label: 'When', width: 90 },
  { label: 'Status', width: 46 },
  { label: 'Category', width: 90 },
  { label: 'Model', width: 94 },
  { label: 'In', width: 44 },
  { label: 'Out', width: 44 },
  { label: 'ms', width: 40 },
];

export interface LayoutText {
  readonly kind: 'text';
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly bold: boolean;
}

export interface LayoutTable {
  readonly kind: 'table';
  readonly x: number;
  readonly y: number;
  readonly columns: readonly ReportColumn[];
  readonly header: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly rowHeight: number;
  readonly size: number;
}

export interface LayoutPage {
  readonly blocks: readonly (LayoutText | LayoutTable)[];
}

export interface LayoutPlan {
  readonly pages: readonly LayoutPage[];
}

type ReportItem =
  | {
      readonly kind: 'text';
      readonly text: string;
      readonly size: number;
      readonly bold: boolean;
      readonly height: number;
    }
  | {
      readonly kind: 'table';
      readonly columns: readonly ReportColumn[];
      readonly header: readonly string[];
      readonly rows: readonly (readonly string[])[];
      readonly rowHeight: number;
      readonly size: number;
    };

const WHOLE = new Intl.NumberFormat('en-US');

export function planReport(report: ReportData): LayoutPlan {
  const pages: LayoutPage[] = [];
  let blocks: (LayoutText | LayoutTable)[] = [];
  let top = PAGE.height - PAGE.marginTop;

  const startPage = (): void => {
    pages.push({ blocks });
    blocks = [];
    top = PAGE.height - PAGE.marginTop;
  };

  for (const item of reportItems(report)) {
    if (item.kind === 'text') {
      if (top - item.height < PAGE.marginBottom) {
        startPage();
      }

      top -= item.height;
      blocks.push({
        kind: 'text',
        text: item.text,
        x: PAGE.marginLeft,
        y: top + BASELINE_OFFSET,
        size: item.size,
        bold: item.bold,
      });
      continue;
    }

    let index = 0;

    do {
      if (top - item.rowHeight * 2 < PAGE.marginBottom) {
        startPage();
      }

      const tableTop = top;
      top -= item.rowHeight;
      const capacity = Math.floor((top - PAGE.marginBottom) / item.rowHeight);
      const slice = item.rows.slice(index, index + Math.max(capacity, 1));
      index += slice.length;
      top -= slice.length * item.rowHeight;

      blocks.push({
        kind: 'table',
        x: PAGE.marginLeft,
        y: tableTop,
        columns: item.columns,
        header: item.header,
        rows: slice,
        rowHeight: item.rowHeight,
        size: item.size,
      });

      if (index < item.rows.length) {
        startPage();
      }
    } while (index < item.rows.length);
  }

  pages.push({ blocks });

  return { pages };
}

export function tableCellX(table: LayoutTable, column: number): number {
  let x = table.x;

  for (let index = 0; index < column; index += 1) {
    x += table.columns[index]?.width ?? 0;
  }

  return x;
}

export function tableRowBaseline(table: LayoutTable, row: number): number {
  return table.y - (row + 1) * table.rowHeight + BASELINE_OFFSET;
}

export function truncateToWidth(text: string, width: number, size: number): string {
  const maximum = Math.max(1, Math.floor(width / (size * 0.5)));

  if (text.length <= maximum) {
    return text;
  }

  return `${text.slice(0, maximum - 1)}.`;
}

export interface PlacedCell {
  readonly text: string;
  readonly x: number;
  readonly baseline: number;
}

export function placedCells(table: LayoutTable, cells: readonly string[], row: number): PlacedCell[] {
  return cells.map((cell, column) => ({
    text: truncateToWidth(cell, table.columns[column]?.width ?? 0, table.size),
    x: tableCellX(table, column),
    baseline: tableRowBaseline(table, row),
  }));
}

export function formatMoment(value: Date): string {
  return `${value.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export function formatWhole(value: number): string {
  return WHOLE.format(value);
}

function reportItems(report: ReportData): readonly ReportItem[] {
  const { totals, breakdown, topCategories, entries } = report.aggregate;

  return [
    {
      kind: 'text',
      text: REPORT_TITLE,
      size: TITLE_SIZE,
      bold: true,
      height: TITLE_HEIGHT,
    },
    {
      kind: 'text',
      text: `Generated ${formatMoment(report.generatedAt)} · period ${formatMoment(report.periodFrom)} to ${formatMoment(report.periodTo)}`,
      size: TEXT_SIZE,
      bold: false,
      height: TEXT_HEIGHT,
    },
    { kind: 'text', text: 'Totals', size: HEADING_SIZE, bold: true, height: HEADING_HEIGHT },
    {
      kind: 'text',
      text: `Attempts ${formatWhole(totals.attempts)} · Succeeded ${formatWhole(totals.succeeded)} · Repaired ${formatWhole(totals.repaired)} · Failed ${formatWhole(totals.failed)}`,
      size: TEXT_SIZE,
      bold: false,
      height: TEXT_HEIGHT,
    },
    {
      kind: 'text',
      text: `Tokens ${formatWhole(totals.inputTokens)} in · ${formatWhole(totals.outputTokens)} out · repair rate ${formatWhole(Math.round(totals.repairRate * 100))}%`,
      size: TEXT_SIZE,
      bold: false,
      height: TEXT_HEIGHT,
    },
    {
      kind: 'text',
      text: `Average duration ${formatWhole(totals.avgDurationMs)} ms · 95th percentile ${formatWhole(totals.p95DurationMs)} ms`,
      size: TEXT_SIZE,
      bold: false,
      height: TEXT_HEIGHT,
    },
    { kind: 'text', text: 'Activity per day', size: HEADING_SIZE, bold: true, height: HEADING_HEIGHT },
    {
      kind: 'table',
      columns: DAY_COLUMNS,
      header: DAY_COLUMNS.map((column) => column.label),
      rows: breakdown.map((day) => [
        day.day,
        formatWhole(day.attempts),
        formatWhole(day.inputTokens),
        formatWhole(day.outputTokens),
      ]),
      rowHeight: ROW_HEIGHT,
      size: TABLE_SIZE,
    },
    {
      kind: 'text',
      text: 'Most used categories',
      size: HEADING_SIZE,
      bold: true,
      height: HEADING_HEIGHT,
    },
    {
      kind: 'table',
      columns: CATEGORY_COLUMNS,
      header: CATEGORY_COLUMNS.map((column) => column.label),
      rows: topCategories.map((category) => [
        category.category,
        formatWhole(category.attempts),
        formatWhole(category.inputTokens),
        formatWhole(category.outputTokens),
      ]),
      rowHeight: ROW_HEIGHT,
      size: TABLE_SIZE,
    },
    { kind: 'text', text: 'Attempts', size: HEADING_SIZE, bold: true, height: HEADING_HEIGHT },
    {
      kind: 'table',
      columns: ENTRY_COLUMNS,
      header: ENTRY_COLUMNS.map((column) => column.label),
      rows: entries.map(entryRow),
      rowHeight: ROW_HEIGHT,
      size: TABLE_SIZE,
    },
  ];
}

function entryRow(entry: ReportEntry): readonly string[] {
  return [
    entry.id.slice(0, 8),
    formatMoment(entry.createdAt),
    entry.status,
    entry.category ?? 'uncategorised',
    entry.model,
    entry.inputTokens === null ? '-' : formatWhole(entry.inputTokens),
    entry.outputTokens === null ? '-' : formatWhole(entry.outputTokens),
    entry.durationMs === null ? '-' : formatWhole(entry.durationMs),
  ];
}
