   
                            
  
                                                                             
                                                                          
                                                                            
                                                                      
            
  
                                                                          
                                                                       
                                          
   

import type { ReportData, ReportEntry } from './report-data';
import type { ReportKind } from './report-kind';
import { measureText, toPrintable, wrapText } from './report-font';
import {
  attentionOf,
  dayOf,
  formatDuration,
  formatShare,
  formatSpan,
  formatWhole,
  observationsOf,
  reportMetrics,
} from './report-metrics';
import type { ReportMetrics } from './report-metrics';
import {
  BLOCK_GAP,
  CARD_GAP,
  CARD_HEIGHT,
  CHART_HEIGHT,
  COLORS,
  CONTENT_BOTTOM,
  CONTENT_LEFT,
  CONTENT_RIGHT,
  CONTENT_TOP,
  CONTENT_WIDTH,
  COVER_BAND_HEIGHT,
  HEADER_HEIGHT,
  HEADING_GAP,
  HEADING_RULE_GAP,
  PAGE,
  STYLES,
  TABLE_HEADER_HEIGHT,
  TABLE_LINE_HEIGHT,
  TABLE_ROW_HEIGHT,
  baselineOf,
} from './report-tokens';
import type { TextStyle } from './report-tokens';

export const REPORT_TITLES: Readonly<Record<ReportKind, string>> = {
  usage: 'Strata activity report',
  operations: 'Strata operations report',
  combined: 'Strata activity and operations report',
};

                                                                        
const TABLE_TEXT_OFFSET = 9;

                                                                               
const MINIMUM_ROWS_BEFORE_A_BREAK = 3;

const MAXIMUM_LINES_IN_A_CELL = 2;

const MAXIMUM_LINES_OF_A_PARAGRAPH = 6;

const MAXIMUM_LINES_OF_A_NOTE = 3;

                                                   
const CELL_PADDING = 4;

export interface LayoutText {
  readonly kind: 'text';
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly bold: boolean;
  readonly color: string;
}

export interface LayoutRect {
  readonly kind: 'rect';
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill: string | null;
  readonly stroke: string | null;
  readonly lineWidth: number;
}

export interface LayoutLine {
  readonly kind: 'line';
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly color: string;
  readonly lineWidth: number;
}

export interface ReportColumn {
  readonly label: string;
  readonly width: number;
  readonly align: 'left' | 'right';
}

export interface LayoutRow {
  readonly cells: readonly string[];
  readonly height: number;
  readonly emphasis: boolean;
     
                             
    
                                                                        
                                                                         
                                      
     
  readonly colors?: readonly (string | null)[];
}

export interface LayoutTable {
  readonly kind: 'table';
  readonly x: number;
  readonly y: number;
  readonly columns: readonly ReportColumn[];
  readonly header: readonly string[];
  readonly rows: readonly LayoutRow[];
  readonly rowTops: readonly number[];
  readonly headerHeight: number;
  readonly size: number;
  readonly fill: string;
  readonly zebra: string | null;
  readonly rule: string;
}

export type LayoutBlock = LayoutText | LayoutRect | LayoutLine | LayoutTable;

export interface LayoutPage {
  readonly blocks: readonly LayoutBlock[];
}

export interface LayoutPlan {
  readonly pages: readonly LayoutPage[];
  readonly metadata: ReportMetadata;
}

export interface ReportMetadata {
  readonly title: string;
  readonly author: string;
  readonly subject: string;
  readonly keywords: string;
  readonly creationDate: Date;
}

export const DAY_COLUMNS: readonly ReportColumn[] = [
  { label: 'Day', width: 120, align: 'left' },
  { label: 'Attempts', width: 70, align: 'right' },
  { label: 'Answered', width: 75, align: 'right' },
  { label: 'Tokens in', width: 125, align: 'right' },
  { label: 'Tokens out', width: 125, align: 'right' },
];

export const CATEGORY_COLUMNS: readonly ReportColumn[] = [
  { label: 'Category', width: 165, align: 'left' },
  { label: 'Attempts', width: 70, align: 'right' },
  { label: 'Share', width: 60, align: 'right' },
  { label: 'Tokens in', width: 110, align: 'right' },
  { label: 'Tokens out', width: 110, align: 'right' },
];

export const ENTRY_COLUMNS: readonly ReportColumn[] = [
  { label: 'Ref', width: 52, align: 'left' },
  { label: 'When (UTC)', width: 86, align: 'left' },
  { label: 'Status', width: 46, align: 'left' },
  { label: 'Category', width: 74, align: 'left' },
  { label: 'Model', width: 104, align: 'left' },
  { label: 'Tokens in', width: 48, align: 'right' },
  { label: 'Tokens out', width: 54, align: 'right' },
  { label: 'Time (ms)', width: 51, align: 'right' },
];

export const MEASURE_COLUMNS: readonly ReportColumn[] = [
  { label: 'Measure', width: 245, align: 'left' },
  { label: 'Count', width: 135, align: 'right' },
  { label: 'Share of the total', width: 135, align: 'right' },
];

export const LATE_TASK_COLUMNS: readonly ReportColumn[] = [
  { label: 'Task', width: 300, align: 'left' },
  { label: 'Due', width: 110, align: 'left' },
  { label: 'Late by', width: 105, align: 'right' },
];

export const NODE_COLUMNS: readonly ReportColumn[] = [
  { label: 'Node', width: 335, align: 'left' },
  { label: 'Failures', width: 180, align: 'right' },
];

export interface PlacedCell {
  readonly column: number;
  readonly text: string;
  readonly x: number;
  readonly baseline: number;
}

type ReportItem =
  | { readonly kind: 'heading'; readonly text: string }
  | { readonly kind: 'text'; readonly text: string; readonly style: TextStyle }
  | { readonly kind: 'note'; readonly text: string }
  | { readonly kind: 'cards'; readonly cards: readonly MetricCard[] }
  | { readonly kind: 'chart'; readonly bars: readonly ChartBar[] }
  | {
      readonly kind: 'table';
      readonly title: string;
      readonly columns: readonly ReportColumn[];
      readonly header: readonly string[];
      readonly rows: readonly LayoutRow[];
    };

export interface MetricCard {
  readonly label: string;
  readonly value: string;
  readonly caption: string | null;
                                                                                  
  readonly color?: string | null;
  readonly delta?: string | null;
}

export interface ChartBar {
  readonly label: string;
  readonly value: number;
}

interface Section {
  readonly name: string;
  readonly page: number;
}

interface FlowState {
  readonly pages: LayoutPage[];
  readonly sections: Section[];
  blocks: LayoutBlock[];
  y: number;
}

   
                          
  
                                                                      
                                                                   
   
export function planReport(report: ReportData): LayoutPlan {
  const metrics = reportMetrics(report.aggregate);
  const body = flowItems(reportItems(report, metrics));
  const total = body.pages.length + 1;
  const cover = coverPage(report, metrics, body.sections, total);
  const pages = [cover, ...body.pages.map((page, index) => withChrome(page, index + 2, total, report))];

  return { pages: pages.map(printablePage), metadata: metadataOf(report) };
}

   
                                       
  
                                                                          
                                                                           
                                                  
   
function metadataOf(report: ReportData): ReportMetadata {
  return {
    title: `${REPORT_TITLES[report.kind]} · ${periodLine(report)}`,
    author: report.owner ?? 'Strata',
    subject: `The activity of the account between ${periodLine(report)}.`,
    keywords: 'strata, report, usage, activity',
    creationDate: report.generatedAt,
  };
}

   
                                        
  
                                                                             
                                                                          
             
   
function printablePage(page: LayoutPage): LayoutPage {
  return {
    blocks: page.blocks.map((block) => (block.kind === 'text' ? { ...block, text: toPrintable(block.text) } : block)),
  };
}

export function tableCellX(table: LayoutTable, column: number): number {
  let x = table.x;

  for (let index = 0; index < column; index += 1) {
    x += table.columns[index]?.width ?? 0;
  }

  return x;
}

   
                                    
  
                                                                   
   
export function tableRowBaseline(table: LayoutTable, row: number): number {
  if (row === 0) {
    return baselineOf(table.y, STYLES.tableHead);
  }

  const top = table.rowTops[row - 1] ?? table.y;

  return top + TABLE_TEXT_OFFSET;
}

   
                                                              
  
                                                                            
                                                                
   
export function placedCells(table: LayoutTable, row: number): readonly PlacedCell[] {
  const cells = row === 0 ? table.header : (table.rows[row - 1]?.cells ?? []);
  const bold = row === 0;
  const baseline = tableRowBaseline(table, row);
  const placed: PlacedCell[] = [];

  for (const [column, cell] of cells.entries()) {
    const definition = table.columns[column];
    const left = tableCellX(table, column);
    const lines = cell.split('\n');

    for (const [line, text] of lines.entries()) {
      const width = measureText(text, table.size, bold);
      const room = (definition?.width ?? 0) - (bold ? CELL_PADDING * 2 : 0);
      const x =
        definition?.align === 'right'
          ? left + (definition?.width ?? 0) - width - (bold ? CELL_PADDING : 0)
          : left + (bold ? CELL_PADDING : 0);

      void room;

      placed.push({ column, text, x, baseline: baseline + line * TABLE_LINE_HEIGHT });
    }
  }

  return placed;
}

export function formatMoment(value: Date): string {
  return `${value.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

   
                                                       
  
                                                                            
   
export function formatMomentShort(value: Date): string {
  return value.toISOString().slice(0, 16).replace('T', ' ');
}

   
                                       
  
                                                                           
                             
   
function textLines(text: string, size: number, maximum: number): readonly string[] {
  return wrapText(toPrintable(text), CONTENT_WIDTH, size, false, maximum);
}

   
                                             
  
                                                                             
                                                                     
   
export function cellText(text: string, width: number, size: number): string {
  return wrapText(toPrintable(text), width, size, false, MAXIMUM_LINES_IN_A_CELL).join('\n');
}

function reportItems(report: ReportData, metrics: ReportMetrics): readonly ReportItem[] {
  const items: ReportItem[] = [];

  items.push({ kind: 'heading', text: 'Executive summary' });
  items.push({ kind: 'cards', cards: summaryCards(report, metrics) });

  for (const observation of observationsOf(report, metrics)) {
    items.push({ kind: 'text', text: `- ${observation}`, style: STYLES.body });
  }

  const attention = attentionOf(report, metrics);

  if (attention.length > 0) {
    items.push({ kind: 'heading', text: 'What to look at' });

    for (const line of attention) {
      items.push({ kind: 'text', text: `- ${line}`, style: STYLES.body });
    }
  }

  if (holdsUsage(report.kind)) {
    items.push(...usageItems(report, metrics));
  }

  if (holdsOperations(report.kind)) {
    items.push(...operationsItems(report));
  }

  items.push(...closingItems(report));

  return items;
}

function holdsUsage(kind: ReportKind): boolean {
  return kind === 'usage' || kind === 'combined';
}

function holdsOperations(kind: ReportKind): boolean {
  return kind === 'operations' || kind === 'combined';
}

function usageItems(report: ReportData, metrics: ReportMetrics): readonly ReportItem[] {
  const items: ReportItem[] = [];

  items.push({ kind: 'heading', text: 'Activity per day' });

  if (report.aggregate.breakdown.length === 0) {
    items.push({ kind: 'note', text: 'No activity was recorded in this period.' });
  } else {
    items.push({
      kind: 'chart',
      bars: report.aggregate.breakdown.map((day) => ({ label: day.day, value: day.attempts })),
    });
    items.push({
      kind: 'table',
      title: 'Activity per day',
      columns: DAY_COLUMNS,
      header: DAY_COLUMNS.map((column) => column.label),
      rows: preparedRows(
        DAY_COLUMNS,
        report.aggregate.breakdown.map((day) =>
          row([
            dayOf(day.day),
            formatWhole(day.attempts),
            formatShare(percentOf(day.answered, day.attempts)),
            formatWhole(day.inputTokens),
            formatWhole(day.outputTokens),
          ]),
        ),
      ),
    });
  }

  items.push({ kind: 'heading', text: 'Most used categories' });

  if (report.aggregate.topCategories.length === 0) {
    items.push({ kind: 'note', text: 'No classification was made in this period.' });
  } else {
    items.push({
      kind: 'table',
      title: 'Most used categories',
      columns: CATEGORY_COLUMNS,
      header: CATEGORY_COLUMNS.map((column) => column.label),
      rows: preparedRows(CATEGORY_COLUMNS, [
        ...report.aggregate.topCategories.map((category) =>
          row([
            category.category,
            formatWhole(category.attempts),
            formatShare(percentOf(category.attempts, metrics.attempts)),
            formatWhole(category.inputTokens),
            formatWhole(category.outputTokens),
          ]),
        ),
        emphasisRow([
          'Total',
          formatWhole(metrics.attempts),
          '100%',
          formatWhole(report.aggregate.totals.inputTokens),
          formatWhole(report.aggregate.totals.outputTokens),
        ]),
      ]),
    });
  }

  items.push(...attemptItems(report, metrics));

  return items;
}

function operationsItems(report: ReportData): readonly ReportItem[] {
  const items: ReportItem[] = [];
  const { tasks, runs, failingNodes, lateTasks } = report.aggregate;

  items.push({ kind: 'heading', text: 'Tasks' });

  if (tasks.tasks === 0) {
    items.push({ kind: 'note', text: 'No task was made in this period.' });
  } else {
    items.push({
      kind: 'table',
      title: 'Tasks',
      columns: MEASURE_COLUMNS,
      header: MEASURE_COLUMNS.map((column) => column.label),
      rows: preparedRows(MEASURE_COLUMNS, [
        row(['Tasks made', formatWhole(tasks.tasks), '100%']),
        row(['In hand', formatWhole(tasks.inHand), formatShare(percentOf(tasks.inHand, tasks.tasks))]),
        row(['Still open', formatWhole(tasks.open), formatShare(percentOf(tasks.open, tasks.tasks))]),
        row(['In progress', formatWhole(tasks.inProgress), formatShare(percentOf(tasks.inProgress, tasks.tasks))]),
        row([
          'Finished in the period',
          formatWhole(tasks.finished),
          formatShare(percentOf(tasks.finished, tasks.tasks)),
        ]),
        row(['Done now', formatWhole(tasks.done), formatShare(percentOf(tasks.done, tasks.tasks))]),
        row([
          'Of high priority',
          formatWhole(tasks.highPriority),
          formatShare(percentOf(tasks.highPriority, tasks.tasks)),
        ]),
        row([
          'Classified by the model',
          formatWhole(tasks.classified),
          formatShare(percentOf(tasks.classified, tasks.tasks)),
        ]),
        row([
          'With a date they are due',
          formatWhole(tasks.withADueDate),
          formatShare(percentOf(tasks.withADueDate, tasks.tasks)),
        ]),
        row(
          ['Late', formatWhole(tasks.overdue), formatShare(percentOf(tasks.overdue, tasks.tasks))],
          [null, tasks.overdue > 0 ? COLORS.danger : null, null],
        ),
        row(['Put away', formatWhole(tasks.archived), formatShare(percentOf(tasks.archived, tasks.tasks))]),
      ]),
    });
  }

  items.push({ kind: 'heading', text: 'Workflow runs' });

  if (runs.runs === 0) {
    items.push({ kind: 'note', text: 'No workflow was run in this period.' });
  } else {
    items.push({
      kind: 'table',
      title: 'Workflow runs',
      columns: MEASURE_COLUMNS,
      header: MEASURE_COLUMNS.map((column) => column.label),
      rows: preparedRows(MEASURE_COLUMNS, [
        row(['Runs made', formatWhole(runs.runs), '100%']),
        row(['Completed', formatWhole(runs.completed), formatShare(percentOf(runs.completed, runs.runs))]),
        row(
          ['Failed', formatWhole(runs.failed), formatShare(percentOf(runs.failed, runs.runs))],
          [null, runs.failed > 0 ? COLORS.danger : null, null],
        ),
        row(['Still running', formatWhole(runs.running), formatShare(percentOf(runs.running, runs.runs))]),
        row(['Average run', formatDuration(runs.averageDurationMs), '-']),
        row(['95th percentile', formatDuration(runs.p95DurationMs), '-']),
      ]),
    });
  }

  if (lateTasks.length > 0) {
    items.push({ kind: 'heading', text: 'The tasks that are late' });
    items.push({
      kind: 'table',
      title: 'The tasks that are late',
      columns: LATE_TASK_COLUMNS,
      header: LATE_TASK_COLUMNS.map((column) => column.label),
      rows: preparedRows(
        LATE_TASK_COLUMNS,
        lateTasks.map((task) =>
          row([task.title, formatMomentShort(task.dueAt), formatSpan(task.lateByMs)], [null, null, COLORS.danger]),
        ),
      ),
    });
  }

  if (failingNodes.length > 0) {
    items.push({ kind: 'heading', text: 'The nodes that failed the most' });
    items.push({
      kind: 'table',
      title: 'The nodes that failed the most',
      columns: NODE_COLUMNS,
      header: NODE_COLUMNS.map((column) => column.label),
      rows: preparedRows(
        NODE_COLUMNS,
        failingNodes.map((node) => row([node.nodeId, formatWhole(node.failures)])),
      ),
    });
  }

  return items;
}

function attemptItems(report: ReportData, metrics: ReportMetrics): readonly ReportItem[] {
  const items: ReportItem[] = [];

  items.push({ kind: 'heading', text: 'Attempts' });

  if (metrics.truncated) {
    items.push({
      kind: 'note',
      text: `Showing the ${formatWhole(metrics.shownEntries)} newest attempts of ${formatWhole(
        metrics.totalEntries,
      )}. The totals above cover every attempt of the period.`,
    });
  }

  if (report.reportId !== null) {
    items.push({
      kind: 'note',
      text: `Every attempt of the period is also available as a table of values, at /api/v1/reports/${report.reportId}/export.`,
    });
  }

  if (report.aggregate.entries.length === 0) {
    items.push({ kind: 'note', text: 'No attempts were recorded in this period.' });
  } else {
    items.push({
      kind: 'table',
      title: 'Attempts',
      columns: ENTRY_COLUMNS,
      header: ENTRY_COLUMNS.map((column) => column.label),
      rows: preparedRows(
        ENTRY_COLUMNS,
        report.aggregate.entries.map((entry) => entryRow(entry)),
      ),
    });
  }

  return items;
}

   
                                   
   
function closingItems(report: ReportData): readonly ReportItem[] {
  const items: ReportItem[] = [];

  items.push({ kind: 'heading', text: 'About this report' });
  items.push({
    kind: 'text',
    text: `The period covers ${periodLine(report)}. The report was made on ${formatMoment(report.generatedAt)}.`,
    style: STYLES.body,
  });
  items.push({
    kind: 'text',
    text:
      report.kind === 'operations'
        ? 'Every number is counted from the tasks and the workflow runs of the account in the period, and from the steps of the runs that failed.'
        : 'Every number is counted from the classification attempts of the account. An attempt that was repaired by a second attempt counts as an answer, and the attempts table holds the newest attempts of the period.',
    style: STYLES.body,
  });

  return items;
}

   
                                 
  
                                                                            
                                                               
   
function answerRateColor(rate: number): string | null {
  if (rate >= 90) {
    return COLORS.success;
  }

  if (rate < 70) {
    return COLORS.danger;
  }

  return null;
}

   
                                                                
  
                                                                          
                                                                        
   
function attemptDelta(metrics: ReportMetrics): string | null {
  const change = metrics.comparison.attemptChange;

  if (change === null) {
    return metrics.comparison.empty ? 'nothing before' : null;
  }

  const rounded = Math.round(Math.abs(change));
  const direction = change > 0 ? 'more' : 'fewer';

  if (rounded === 0) {
    return 'the same as before';
  }

  return `${rounded}% ${direction} than before`;
}

function summaryCards(report: ReportData, metrics: ReportMetrics): readonly MetricCard[] {
  const { tasks, runs } = report.aggregate;

  if (report.kind === 'operations') {
    return [
      { label: 'Tasks', value: formatWhole(tasks.tasks), caption: 'made in the period' },
      { label: 'In hand', value: formatWhole(tasks.inHand), caption: 'open and in progress' },
      { label: 'Runs', value: formatWhole(runs.runs), caption: 'of the workflows' },
      { label: 'Failed', value: formatWhole(runs.failed), caption: 'of the runs' },
    ];
  }

  if (report.kind === 'combined') {
    return [
      { label: 'Attempts', value: formatWhole(metrics.attempts), caption: 'of the model' },
      { label: 'Tasks', value: formatWhole(tasks.tasks), caption: 'made in the period' },
      { label: 'Runs', value: formatWhole(runs.runs), caption: 'of the workflows' },
      {
        label: 'Answered',
        value: formatShare(metrics.successRate),
        caption: `${formatWhole(metrics.usable)} answers`,
        color: answerRateColor(metrics.successRate),
      },
    ];
  }

  return [
    {
      label: 'Attempts',
      value: formatWhole(metrics.attempts),
      caption: `${formatWhole(metrics.days)} days`,
      delta: attemptDelta(metrics),
    },
    {
      label: 'Answered',
      value: formatShare(metrics.successRate),
      caption: `${formatWhole(metrics.usable)} answers`,
      color: answerRateColor(metrics.successRate),
    },
    { label: 'Tokens', value: formatWhole(metrics.totalTokens), caption: 'in and out' },
    { label: '95th percentile', value: formatDuration(metrics.p95DurationMs), caption: 'per attempt' },
  ];
}

function percentOf(part: number, whole: number): number {
  if (whole === 0) {
    return 0;
  }

  return (part / whole) * 100;
}

function row(cells: readonly string[], colors?: readonly (string | null)[]): LayoutRow {
  return { cells, height: TABLE_ROW_HEIGHT, emphasis: false, ...(colors === undefined ? {} : { colors }) };
}

function emphasisRow(cells: readonly string[]): LayoutRow {
  return { cells, height: TABLE_ROW_HEIGHT + 2, emphasis: true };
}

function preparedRows(columns: readonly ReportColumn[], rows: readonly LayoutRow[]): readonly LayoutRow[] {
  return rows.map((row) => {
    const cells = columns.map((column, position) =>
      cellText(row.cells[position] ?? '', column.width - CELL_PADDING * 2, STYLES.table.size),
    );
    const lines = cells.reduce((most, cell) => Math.max(most, cell.split('\n').length), 1);
    const height = Math.max(row.height, lines * TABLE_LINE_HEIGHT + 3);

    return {
      cells,
      height,
      emphasis: row.emphasis,
      ...(row.colors === undefined ? {} : { colors: row.colors }),
    };
  });
}

   
                                         
  
                                                                              
                                                                          
                             
   
function statusColor(status: string): string | null {
  if (status === 'failed') {
    return COLORS.danger;
  }

  if (status === 'repaired') {
    return COLORS.warning;
  }

  return null;
}

function entryRow(entry: ReportEntry): LayoutRow {
  return row(
    [
      entry.id.slice(0, 8),
      formatMomentShort(entry.createdAt),
      entry.status,
      entry.category ?? 'uncategorised',
      entry.model,
      entry.inputTokens === null ? '-' : formatWhole(entry.inputTokens),
      entry.outputTokens === null ? '-' : formatWhole(entry.outputTokens),
      entry.durationMs === null ? '-' : formatWhole(entry.durationMs),
    ],
    [null, null, statusColor(entry.status), null, null, null, null],
  );
}

function periodLine(report: ReportData): string {
  return `${dayOf(report.periodFrom.toISOString().slice(0, 10))} to ${dayOf(report.periodTo.toISOString().slice(0, 10))}`;
}

function flowItems(items: readonly ReportItem[]): {
  readonly pages: LayoutPage[];
  readonly sections: readonly Section[];
} {
  const state: FlowState = { pages: [], sections: [], blocks: [], y: CONTENT_TOP };

  const startPage = (): void => {
    state.pages.push({ blocks: state.blocks });
    state.blocks = [];
    state.y = CONTENT_TOP;
  };

  for (const item of items) {
    if (item.kind === 'heading') {
                                                                          
                                                                             
                                                                          
                       
      if (state.y + HEADING_GAP + STYLES.heading.height + HEADING_RULE_GAP + STYLES.body.height > CONTENT_BOTTOM) {
        startPage();
      }

      state.sections.push({ name: item.text, page: state.pages.length + 1 });
      state.y += HEADING_GAP;
      state.blocks.push({
        kind: 'text',
        text: item.text,
        x: CONTENT_LEFT,
        y: baselineOf(state.y, STYLES.heading),
        size: STYLES.heading.size,
        bold: STYLES.heading.bold,
        color: STYLES.heading.color,
      });
      state.y += STYLES.heading.height;
      state.blocks.push({
        kind: 'line',
        x1: CONTENT_LEFT,
        y1: state.y + 4,
        x2: CONTENT_RIGHT,
        y2: state.y + 4,
        color: COLORS.border,
        lineWidth: 0.6,
      });
      state.y += HEADING_RULE_GAP;
      continue;
    }

    if (item.kind === 'text') {
      const lines = textLines(item.text, item.style.size, MAXIMUM_LINES_OF_A_PARAGRAPH);

      for (const line of lines) {
        if (state.y + item.style.height > CONTENT_BOTTOM) {
          startPage();
        }

        state.blocks.push({
          kind: 'text',
          text: line,
          x: CONTENT_LEFT,
          y: baselineOf(state.y, item.style),
          size: item.style.size,
          bold: item.style.bold,
          color: item.style.color,
        });
        state.y += item.style.height;
      }

      continue;
    }

    if (item.kind === 'note') {
      for (const line of textLines(item.text, STYLES.small.size, MAXIMUM_LINES_OF_A_NOTE)) {
        if (state.y + STYLES.small.height > CONTENT_BOTTOM) {
          startPage();
        }

        state.blocks.push({
          kind: 'text',
          text: line,
          x: CONTENT_LEFT,
          y: baselineOf(state.y, STYLES.small),
          size: STYLES.small.size,
          bold: STYLES.small.bold,
          color: COLORS.muted,
        });
        state.y += STYLES.small.height;
      }

      state.y += BLOCK_GAP;
      continue;
    }

    if (item.kind === 'cards') {
      if (state.y + CARD_HEIGHT > CONTENT_BOTTOM) {
        startPage();
      }

      const cardWidth = (CONTENT_WIDTH - (item.cards.length - 1) * CARD_GAP) / item.cards.length;

      for (const [index, card] of item.cards.entries()) {
        const x = CONTENT_LEFT + index * (cardWidth + CARD_GAP);

        state.blocks.push(...cardBlocks(card, x, state.y, cardWidth));
      }

      state.y += CARD_HEIGHT + BLOCK_GAP;
      continue;
    }

    if (item.kind === 'chart') {
      if (state.y + CHART_HEIGHT > CONTENT_BOTTOM) {
        startPage();
      }

      state.blocks.push(...chartBlocks(item.bars, state.y));
      state.y += CHART_HEIGHT + BLOCK_GAP;
      continue;
    }

    flowTable(state, item);
  }

  state.pages.push({ blocks: state.blocks });

  return { pages: state.pages, sections: state.sections };
}

function flowTable(state: FlowState, item: Extract<ReportItem, { kind: 'table' }>): void {
  let index = 0;
  let first = true;

  while (index < item.rows.length) {
    const capacity = capacityOf(state.y, item.rows, index);

    if (capacity === 0) {
      startPageOf(state);
      continue;
    }

    const remaining = item.rows.length - index;
    const wanted = first && remaining > MINIMUM_ROWS_BEFORE_A_BREAK ? MINIMUM_ROWS_BEFORE_A_BREAK : 1;

    if (capacity < wanted) {
      startPageOf(state);
      first = false;
      continue;
    }

    const chunk = item.rows.slice(index, index + capacity);
    const table = tableBlock(item, chunk, state.y);

    state.blocks.push(table);
    state.y += table.headerHeight;

    for (const row of chunk) {
      state.y += row.height;
    }

    index += chunk.length;
    first = false;

    if (index < item.rows.length) {
      startPageOf(state);
      state.blocks.push({
        kind: 'text',
        text: `${item.title} (continued)`,
        x: CONTENT_LEFT,
        y: baselineOf(state.y, STYLES.subheading),
        size: STYLES.subheading.size,
        bold: STYLES.subheading.bold,
        color: STYLES.subheading.color,
      });
      state.y += STYLES.subheading.height + 4;
    }
  }

  state.y += BLOCK_GAP;
}

function startPageOf(state: FlowState): void {
  state.pages.push({ blocks: state.blocks });
  state.blocks = [];
  state.y = CONTENT_TOP;
}

function capacityOf(y: number, rows: readonly LayoutRow[], index: number): number {
  let used = 0;
  let count = 0;

  for (const row of rows.slice(index)) {
    if (y + TABLE_HEADER_HEIGHT + used + row.height > CONTENT_BOTTOM) {
      break;
    }

    used += row.height;
    count += 1;
  }

  return count;
}

function tableBlock(item: Extract<ReportItem, { kind: 'table' }>, rows: readonly LayoutRow[], y: number): LayoutTable {
  const rowTops: number[] = [];
  let top = y + TABLE_HEADER_HEIGHT;

  for (const row of rows) {
    rowTops.push(top);
    top += row.height;
  }

  return {
    kind: 'table',
    x: CONTENT_LEFT,
    y,
    columns: item.columns,
    header: item.header,
    rows,
    rowTops,
    headerHeight: TABLE_HEADER_HEIGHT,
    size: STYLES.table.size,
    fill: COLORS.headerFill,
    zebra: COLORS.surface,
    rule: COLORS.border,
  };
}

function cardBlocks(card: MetricCard, x: number, y: number, width: number): readonly LayoutBlock[] {
  const blocks: LayoutBlock[] = [
    {
      kind: 'rect',
      x,
      y,
      width,
      height: CARD_HEIGHT,
      fill: COLORS.surface,
      stroke: COLORS.border,
      lineWidth: 0.6,
    },
    {
      kind: 'text',
      text: card.label.toUpperCase(),
      x: x + 12,
      y: y + 22,
      size: STYLES.metricLabel.size,
      bold: STYLES.metricLabel.bold,
      color: COLORS.muted,
    },
    {
      kind: 'text',
      text: card.value,
      x: x + 12,
      y: baselineOf(y + 28, STYLES.metricValue),
      size: STYLES.metricValue.size,
      bold: STYLES.metricValue.bold,
      color: card.color ?? STYLES.metricValue.color,
    },
  ];

  if (card.delta !== undefined && card.delta !== null) {
    blocks.push({
      kind: 'text',
      text: card.delta,
      x: x + 12,
      y: y + CARD_HEIGHT - 24,
      size: STYLES.coverMeta.size,
      bold: false,
      color: COLORS.muted,
    });
  }

  if (card.caption !== null) {
    blocks.push({
      kind: 'text',
      text: card.caption,
      x: x + 12,
      y: y + CARD_HEIGHT - 10,
      size: STYLES.coverMeta.size,
      bold: STYLES.coverMeta.bold,
      color: COLORS.faint,
    });
  }

  return blocks;
}

   
                                             
  
                                                                        
                                                                             
                                                                       
                                     
   
export function readableStep(peak: number): number {
  if (peak <= 4) {
    return 1;
  }

  const magnitude = 10 ** Math.floor(Math.log10(peak / 4));

  for (const factor of [1, 2, 5]) {
    const step = factor * magnitude;

    if (peak / step <= 4) {
      return step;
    }
  }

  return 10 * magnitude;
}

function chartBlocks(bars: readonly ChartBar[], y: number): readonly LayoutBlock[] {
  const blocks: LayoutBlock[] = [];
  const plotLeft = CONTENT_LEFT + 34;
  const plotRight = CONTENT_RIGHT;
  const plotTop = y + 14;
  const plotBottom = y + CHART_HEIGHT - 18;
  const peak = bars.reduce((highest, bar) => Math.max(highest, bar.value), 0);
  const step = readableStep(peak);
  const top = peak === 0 ? 0 : Math.ceil(peak / step) * step;
  const scale = top === 0 ? 0 : (plotBottom - plotTop) / top;
  const slot = bars.length === 0 ? 0 : (plotRight - plotLeft) / bars.length;
  const barWidth = Math.max(1, Math.min(16, slot - 2));
  const every = Math.max(1, Math.ceil(bars.length / 10));

  for (let value = step; value <= top; value += step) {
    const line = plotBottom - value * scale;
    const label = formatWhole(value);

    blocks.push({
      kind: 'line',
      x1: plotLeft,
      y1: line,
      x2: plotRight,
      y2: line,
      color: COLORS.border,
      lineWidth: 0.6,
    });

    blocks.push({
      kind: 'text',
      text: label,
      x: plotLeft - 6 - measureText(label, STYLES.coverMeta.size, false),
      y: line + 3,
      size: STYLES.coverMeta.size,
      bold: false,
      color: COLORS.faint,
    });
  }

  blocks.push({
    kind: 'line',
    x1: plotLeft,
    y1: plotBottom,
    x2: plotRight,
    y2: plotBottom,
    color: COLORS.border,
    lineWidth: 0.6,
  });

  for (const [index, bar] of bars.entries()) {
    const x = plotLeft + index * slot + (slot - barWidth) / 2;
    const height = bar.value * scale;

    blocks.push({
      kind: 'rect',
      x,
      y: plotBottom - height,
      width: barWidth,
      height: Math.max(height, 0.5),
      fill: bar.value === peak && peak > 0 ? COLORS.accent : COLORS.accentTint,
      stroke: null,
      lineWidth: 0,
    });

    if (index % every === 0) {
      blocks.push({
        kind: 'text',
        text: bar.label.slice(5),
        x: x + barWidth / 2,
        y: plotBottom + 11,
        size: STYLES.coverMeta.size,
        bold: false,
        color: COLORS.faint,
      });
    }
  }

  const peakLabel = peak === 0 ? 'no attempts' : `peak ${formatWhole(peak)}`;

  blocks.push({
    kind: 'text',
    text: peakLabel,
    x: plotRight - measureText(peakLabel, STYLES.coverMeta.size, false),
    y: plotTop - 4,
    size: STYLES.coverMeta.size,
    bold: false,
    color: COLORS.faint,
  });

  return blocks;
}

   
                                            
  
                                                                            
                                                                              
                                           
   
function coverFacts(report: ReportData, metrics: ReportMetrics): string | null {
  if (report.kind === 'operations') {
    const facts = [`${formatWhole(metrics.tasks.tasks)} tasks`, `${formatWhole(metrics.runs.runs)} runs`];

    if (metrics.tasks.overdue > 0) {
      facts.push(`${formatWhole(metrics.tasks.overdue)} late`);
    }

    return facts.join(' · ');
  }

  if (metrics.attempts === 0) {
    return null;
  }

  return [
    `${formatWhole(metrics.attempts)} attempts`,
    `${formatShare(metrics.successRate)} answered`,
    `${formatWhole(metrics.totalTokens)} tokens`,
  ].join(' · ');
}

function coverPage(
  report: ReportData,
  metrics: ReportMetrics,
  sections: readonly Section[],
  total: number,
): LayoutPage {
  const blocks: LayoutBlock[] = [];

  blocks.push({
    kind: 'rect',
    x: 0,
    y: 0,
    width: PAGE.width,
    height: COVER_BAND_HEIGHT,
    fill: COLORS.band,
    stroke: null,
    lineWidth: 0,
  });
  blocks.push({
    kind: 'text',
    text: 'STRATA',
    x: CONTENT_LEFT,
    y: 52,
    size: STYLES.wordmark.size,
    bold: STYLES.wordmark.bold,
    color: STYLES.wordmark.color,
  });
  blocks.push({
    kind: 'text',
    text: REPORT_TITLES[report.kind],
    x: CONTENT_LEFT,
    y: baselineOf(74, STYLES.coverTitle),
    size: STYLES.coverTitle.size,
    bold: STYLES.coverTitle.bold,
    color: STYLES.coverTitle.color,
  });

  const owner = report.owner ?? 'the account that asked for it';

  blocks.push({
    kind: 'text',
    text: `${periodLine(report)} · ${owner}`,
    x: CONTENT_LEFT,
    y: baselineOf(116, STYLES.coverSubtitle),
    size: STYLES.coverSubtitle.size,
    bold: STYLES.coverSubtitle.bold,
    color: STYLES.coverSubtitle.color,
  });

  const facts = coverFacts(report, metrics);

  if (facts !== null) {
    blocks.push({
      kind: 'text',
      text: facts,
      x: CONTENT_LEFT,
      y: baselineOf(134, STYLES.coverSubtitle),
      size: STYLES.coverSubtitle.size,
      bold: STYLES.coverSubtitle.bold,
      color: STYLES.coverSubtitle.color,
    });
  }

  const cardWidth = (CONTENT_WIDTH - 3 * CARD_GAP) / 4;

  for (const [index, card] of summaryCards(report, metrics).entries()) {
    const x = CONTENT_LEFT + index * (cardWidth + CARD_GAP);

    blocks.push(...cardBlocks(card, x, 200, cardWidth));
  }

  const summary = wrapText(
    toPrintable(
      `This report covers ${periodLine(report)}. It holds ${formatWhole(metrics.attempts)} classification attempts, of which ${formatShare(
        metrics.successRate,
      )} ended in an answer, at a cost of ${formatWhole(metrics.totalTokens)} tokens.`,
    ),
    CONTENT_WIDTH,
    STYLES.body.size,
    false,
    3,
  );

  for (const [index, line] of summary.entries()) {
    blocks.push({
      kind: 'text',
      text: line,
      x: CONTENT_LEFT,
      y: baselineOf(292 + index * STYLES.body.height, STYLES.body),
      size: STYLES.body.size,
      bold: false,
      color: COLORS.muted,
    });
  }

  blocks.push({
    kind: 'text',
    text: "What's inside",
    x: CONTENT_LEFT,
    y: baselineOf(360, STYLES.heading),
    size: STYLES.heading.size,
    bold: STYLES.heading.bold,
    color: STYLES.heading.color,
  });

  for (const [index, section] of sections.entries()) {
    const top = 386 + index * 18;

    blocks.push({
      kind: 'text',
      text: section.name,
      x: CONTENT_LEFT,
      y: baselineOf(top, STYLES.body),
      size: STYLES.body.size,
      bold: false,
      color: COLORS.ink,
    });
    blocks.push({
      kind: 'text',
      text: formatWhole(section.page + 1),
      x: CONTENT_RIGHT - measureText(formatWhole(section.page + 1), STYLES.body.size, false),
      y: baselineOf(top, STYLES.body),
      size: STYLES.body.size,
      bold: false,
      color: COLORS.muted,
    });
  }

  blocks.push({
    kind: 'line',
    x1: CONTENT_LEFT,
    y1: 742,
    x2: CONTENT_RIGHT,
    y2: 742,
    color: COLORS.border,
    lineWidth: 0.6,
  });
  blocks.push({
    kind: 'text',
    text: report.reportId === null ? 'Report' : `Report ${report.reportId}`,
    x: CONTENT_LEFT,
    y: 758,
    size: STYLES.coverMeta.size,
    bold: false,
    color: COLORS.muted,
  });

  const made = `Made on ${formatMoment(report.generatedAt)}`;

  blocks.push({
    kind: 'text',
    text: made,
    x: CONTENT_RIGHT - measureText(made, STYLES.coverMeta.size, false),
    y: 758,
    size: STYLES.coverMeta.size,
    bold: false,
    color: COLORS.muted,
  });
  blocks.push({
    kind: 'text',
    text: 'Confidential. Prepared for the account that asked for this report.',
    x: CONTENT_LEFT,
    y: 774,
    size: STYLES.coverMeta.size,
    bold: false,
    color: COLORS.faint,
  });

  const page = `Page 1 of ${formatWhole(total)}`;

  blocks.push({
    kind: 'text',
    text: page,
    x: CONTENT_RIGHT - measureText(page, STYLES.coverMeta.size, false),
    y: 774,
    size: STYLES.coverMeta.size,
    bold: false,
    color: COLORS.faint,
  });

  return { blocks };
}

function withChrome(page: LayoutPage, number: number, total: number, report: ReportData): LayoutPage {
  const running = `${REPORT_TITLES[report.kind]} · ${periodLine(report)}`;

  const header: LayoutBlock[] = [
    {
      kind: 'text',
      text: 'STRATA',
      x: CONTENT_LEFT,
      y: 34,
      size: STYLES.coverMeta.size,
      bold: true,
      color: COLORS.accent,
    },
    {
      kind: 'text',
      text: running,
      x: CONTENT_RIGHT - measureText(running, STYLES.coverMeta.size, false),
      y: 34,
      size: STYLES.coverMeta.size,
      bold: false,
      color: COLORS.muted,
    },
    {
      kind: 'line',
      x1: CONTENT_LEFT,
      y1: HEADER_HEIGHT - 4,
      x2: CONTENT_RIGHT,
      y2: HEADER_HEIGHT - 4,
      color: COLORS.border,
      lineWidth: 0.6,
    },
  ];

  const rule = PAGE.height - 48;
  const page_ = `Page ${formatWhole(number)} of ${formatWhole(total)}`;

  const footer: LayoutBlock[] = [
    {
      kind: 'line',
      x1: CONTENT_LEFT,
      y1: rule,
      x2: CONTENT_RIGHT,
      y2: rule,
      color: COLORS.border,
      lineWidth: 0.6,
    },
    {
      kind: 'text',
      text: report.owner ?? 'Strata',
      x: CONTENT_LEFT,
      y: rule + 16,
      size: STYLES.coverMeta.size,
      bold: false,
      color: COLORS.faint,
    },
    {
      kind: 'text',
      text: page_,
      x: CONTENT_RIGHT - measureText(page_, STYLES.coverMeta.size, false),
      y: rule + 16,
      size: STYLES.coverMeta.size,
      bold: false,
      color: COLORS.faint,
    },
  ];

  return { blocks: [...header, ...page.blocks, ...footer] };
}
