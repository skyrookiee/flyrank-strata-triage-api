   
                                                            
  
                                                                         
                                                                         
                                                                        
                                                                 
   

import type { ReportAggregate, ReportCategory, ReportDay, ReportTaskDay } from './report-data';
import type { ReportData } from './report-data';

export interface ReportMetrics {
                                        
  readonly attempts: number;
                                                                              
  readonly usable: number;
  readonly successRate: number;
  readonly failureRate: number;
  readonly repairRate: number;
  readonly totalTokens: number;
  readonly averageDurationMs: number;
  readonly p95DurationMs: number;
  readonly busiestDay: ReportDay | null;
  readonly topCategory: ReportCategory | null;
  readonly shownEntries: number;
                                                                            
  readonly totalEntries: number;
                                                                           
  readonly truncated: boolean;
  readonly days: number;
  readonly tasks: ReportAggregate['tasks'];
  readonly runs: ReportAggregate['runs'];
  readonly comparison: ReportComparison;
  readonly taskDays: readonly ReportTaskDay[];
}

   
                                                     
  
                                                                         
                                                                        
                      
   
export interface ReportComparison {
  readonly previousAttempts: number;
  readonly attemptChange: number | null;
  readonly empty: boolean;
}

   
                                
  
                                                                            
                                                                             
                                                  
   
export function reportMetrics(aggregate: ReportAggregate): ReportMetrics {
  const { totals, previous, breakdown, topCategories, entries } = aggregate;
  const attempts = totals.attempts;
  const usable = totals.succeeded + totals.repaired;

  return {
    attempts,
    usable,
    successRate: share(usable, attempts),
    failureRate: share(totals.failed, attempts),
    repairRate: totals.repairRate,
    totalTokens: totals.inputTokens + totals.outputTokens,
    averageDurationMs: totals.avgDurationMs,
    p95DurationMs: totals.p95DurationMs,
    busiestDay: busiestOf(breakdown),
    topCategory: topCategories[0] ?? null,
    shownEntries: entries.length,
    totalEntries: attempts,
    truncated: entries.length < attempts,
    days: breakdown.length,
    tasks: aggregate.tasks,
    runs: aggregate.runs,
    comparison: {
      previousAttempts: previous.attempts,
      attemptChange: change(attempts, previous.attempts),
      empty: previous.attempts === 0,
    },
    taskDays: aggregate.taskDays,
  };
}

   
                                          
  
                                                                         
                                             
   
function change(current: number, previous: number): number | null {
  if (previous === 0) {
    return null;
  }

  return ((current - previous) / previous) * 100;
}

   
                                         
  
                                                                            
                                                           
   
export function observationsOf(report: ReportData, metrics: ReportMetrics): readonly string[] {
  const observations: string[] = [];

  if (report.kind === 'operations' || report.kind === 'combined') {
    observations.push(...observationsOfTheWork(metrics));
  }

  if (report.kind === 'usage' || report.kind === 'combined') {
    observations.push(...observationsOfTheModel(metrics));
  }

  if (observations.length === 0) {
    return ['Nothing was recorded in this period.'];
  }

  return observations;
}

   
                                  
  
                                                                              
                                                                             
                                                                
   
export function attentionOf(report: ReportData, metrics: ReportMetrics): readonly string[] {
  const lines: string[] = [];
  const aboutWork = report.kind === 'operations' || report.kind === 'combined';
  const aboutModel = report.kind === 'usage' || report.kind === 'combined';

  if (aboutWork && metrics.tasks.overdue > 0) {
    lines.push(
      `${formatWhole(metrics.tasks.overdue)} of the tasks are late, and ${formatWhole(
        metrics.tasks.withADueDate,
      )} of them carry a date at all.`,
    );
  }

  if (aboutWork && metrics.runs.failed > 0) {
    lines.push(`${formatWhole(metrics.runs.failed)} of the ${formatWhole(metrics.runs.runs)} workflow runs failed.`);
  }

  if (aboutModel && metrics.attempts > 0 && metrics.failureRate >= 0.05) {
    lines.push(
      `${formatWhole(metrics.attempts - metrics.usable)} of the ${formatWhole(
        metrics.attempts,
      )} attempts failed, which is ${formatShare(metrics.failureRate)} of the period.`,
    );
  }

  if (aboutModel && metrics.repairRate >= 0.1) {
    lines.push(`${formatShare(metrics.repairRate * 100)} of the answers were repaired by a second attempt.`);
  }

  return lines;
}

   
                                                     
  
                                                                      
                                                            
   
function comparisonOf(metrics: ReportMetrics): string | null {
  const change = metrics.comparison.attemptChange;

  if (change === null) {
    return null;
  }

  const rounded = Math.round(Math.abs(change));

  if (rounded === 0) {
    return null;
  }

  const direction = change > 0 ? 'more' : 'fewer';

  return `The period held ${rounded}% ${direction} attempts than the period before.`;
}

function observationsOfTheWork(metrics: ReportMetrics): readonly string[] {
  const observations: string[] = [];

  if (metrics.tasks.tasks === 0 && metrics.runs.runs === 0) {
    return ['No task was made and no workflow was run in this period.'];
  }

  if (metrics.tasks.tasks > 0) {
    observations.push(
      `The account made ${formatWhole(metrics.tasks.tasks)} task${metrics.tasks.tasks === 1 ? '' : 's'}; ${formatWhole(
        metrics.tasks.open,
      )} of them are still open.`,
    );
  }

  if (metrics.tasks.finished > 0) {
    observations.push(
      `${formatWhole(metrics.tasks.finished)} task${metrics.tasks.finished === 1 ? '' : 's'} were finished in the period.`,
    );
  }

  if (metrics.tasks.overdue > 0) {
    observations.push(
      `${formatWhole(metrics.tasks.overdue)} task${metrics.tasks.overdue === 1 ? '' : 's'} of the period are late.`,
    );
  }

  if (metrics.runs.runs > 0) {
    observations.push(
      `${formatWhole(metrics.runs.runs)} workflow run${metrics.runs.runs === 1 ? '' : 's'} were made, of which ${formatWhole(
        metrics.runs.failed,
      )} failed.`,
    );
  }

  const busiest = busiestDayOf(metrics);

  if (busiest !== null) {
    observations.push(
      `${dayOf(busiest.day)} was the busiest day of the work, with ${formatWhole(busiest.tasks)} tasks made.`,
    );
  }

  return observations;
}

   
                               
  
                                                                           
                                                                         
   
function busiestDayOf(metrics: ReportMetrics): { readonly day: string; readonly tasks: number } | null {
  const days = metrics.taskDays;

  if (days.length === 0) {
    return null;
  }

  return days.reduce((busiest, day) => (day.tasks > busiest.tasks ? day : busiest));
}

function observationsOfTheModel(metrics: ReportMetrics): readonly string[] {
  const observations: string[] = [];

  const comparison = comparisonOf(metrics);

  if (comparison !== null) {
    observations.push(comparison);
  }

  if (metrics.attempts === 0) {
    return ['No classification attempts were recorded in this period.'];
  }

  if (metrics.busiestDay !== null) {
    observations.push(
      `${dayOf(metrics.busiestDay.day)} was the busiest day, with ${formatWhole(metrics.busiestDay.attempts)} attempts (${formatShare(
        share(metrics.busiestDay.attempts, metrics.attempts),
      )} of the period).`,
    );
  }

  if (metrics.topCategory !== null) {
    observations.push(
      `${capitalise(metrics.topCategory.category)} was the most classified category, with ${formatShare(
        share(metrics.topCategory.attempts, metrics.attempts),
      )} of the attempts (${formatWhole(metrics.topCategory.attempts)} of ${formatWhole(metrics.attempts)}).`,
    );
  }

  observations.push(
    `${formatWhole(metrics.usable)} of ${formatWhole(metrics.attempts)} attempts ended in an answer (${formatShare(
      metrics.successRate,
    )}); ${formatWhole(metrics.attempts - metrics.usable)} failed (${formatShare(metrics.failureRate)}).`,
  );

  if (metrics.repairRate > 0) {
    observations.push(`${formatShare(metrics.repairRate * 100)} of the answers were repaired by a second attempt.`);
  }

  observations.push(
    `An attempt took ${formatDuration(metrics.averageDurationMs)} on average; the slowest attempt in twenty took ${formatDuration(
      metrics.p95DurationMs,
    )}.`,
  );

  if (metrics.truncated) {
    observations.push(
      `The table of attempts holds the ${formatWhole(metrics.shownEntries)} newest attempts of ${formatWhole(
        metrics.totalEntries,
      )}; the totals above cover all of them.`,
    );
  }

  return observations;
}

export function share(part: number, whole: number): number {
  if (whole === 0) {
    return 0;
  }

  return Math.round((part / whole) * 1000) / 10;
}

export function formatShare(value: number): string {
  return `${formatWhole(Math.round(value))}%`;
}

export function formatWhole(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) {
    return `${formatWhole(milliseconds)} ms`;
  }

  return `${(milliseconds / 1000).toFixed(2)} s`;
}

   
                                       
  
                                                                              
                                                                            
                                            
   
export function formatSpan(milliseconds: number): string {
  if (milliseconds < 0) {
    return 'not yet due';
  }

  const days = Math.floor(milliseconds / 86_400_000);

  if (days >= 1) {
    return `${days} day${days === 1 ? '' : 's'}`;
  }

  const hours = Math.floor(milliseconds / 3_600_000);

  if (hours >= 1) {
    return `${hours} hour${hours === 1 ? '' : 's'}`;
  }

  const minutes = Math.floor(milliseconds / 60_000);

  if (minutes >= 1) {
    return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  }

  return 'less than a minute';
}

export function dayOf(day: string): string {
  const moment = new Date(`${day}T00:00:00.000Z`);

  if (Number.isNaN(moment.getTime())) {
    return day;
  }

  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(moment);
}

function busiestOf(days: readonly ReportDay[]): ReportDay | null {
  let busiest: ReportDay | null = null;

  for (const day of days) {
    if (busiest === null || day.attempts > busiest.attempts) {
      busiest = day;
    }
  }

  return busiest;
}

function capitalise(value: string): string {
  if (value.length === 0) {
    return value;
  }

  return `${value[0]?.toUpperCase() ?? ''}${value.slice(1)}`;
}
