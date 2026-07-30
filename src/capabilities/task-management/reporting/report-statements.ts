import type { ReportListing } from './report-listing';
import { REPORT_COLUMN_LIST } from './report-mapping';

export interface ReportStatement {
  readonly sql: string;
  readonly parameters: unknown[];
}

export interface ReportListingStatements {
  readonly page: ReportStatement;
  readonly count: ReportStatement;
}

export const MAXIMUM_REPORT_CATEGORIES = 5;

export const MAXIMUM_REPORT_ENTRIES = 200;

export const MAXIMUM_REPORT_FAILING_NODES = 5;

export const MAXIMUM_REPORT_LATE_TASKS = 5;

   
                                                                
  
                                                                           
                             
   
export function buildReportListingStatements(ownerId: string, listing: ReportListing): ReportListingStatements {
  const parameters: unknown[] = [ownerId];
  const predicates = ['owner_id = $1'];

  if (listing.kind !== null) {
    parameters.push(listing.kind);
    predicates.push(`kind = $${parameters.length}`);
  }

  const where = predicates.join(' AND ');
  const pageSize = Math.max(1, listing.pageSize);
  const page = Math.max(1, listing.page);

  return {
    page: {
      sql: `SELECT ${REPORT_COLUMN_LIST} FROM reports WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT $${parameters.length + 1} OFFSET $${parameters.length + 2}`,
      parameters: [...parameters, pageSize, (page - 1) * pageSize],
    },
    count: {
      sql: `SELECT count(*) AS total FROM reports WHERE ${where}`,
      parameters: [...parameters],
    },
  };
}

   
                                                 
  
                                                                                
                                                                               
                     
  
                                                                              
                                                                             
                                                  
  
                                                                         
                                                                             
                                         
  
                                                                            
                                                
   
   
                                                  
  
                                                                       
                                                      
   
export function previousWindow(from: Date, to: Date): { readonly from: Date; readonly to: Date } {
  const length = to.getTime() - from.getTime();

  return { from: new Date(from.getTime() - length), to: from };
}

export function buildReportAggregateStatement(ownerId: string, from: Date, to: Date): ReportStatement {
  const previous = previousWindow(from, to);

  return {
    sql: `WITH owner AS (
  SELECT email FROM users WHERE id = $1
),
scoped AS (
  SELECT a.status, a.category, a.input_tokens, a.output_tokens, a.duration_ms, a.created_at
  FROM ai_classifications a
  JOIN tasks t ON t.id = a.task_id
  WHERE t.owner_id = $1 AND a.created_at >= $2 AND a.created_at < $3
),
totals AS (
  SELECT count(*)::int AS attempts,
  count(*) FILTER (WHERE status = 'success')::int AS succeeded,
  count(*) FILTER (WHERE status = 'repaired')::int AS repaired,
  count(*) FILTER (WHERE status = 'failed')::int AS failed,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens,
  coalesce(round(avg(duration_ms)), 0)::int AS avg_duration_ms,
  coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::int AS p95_duration_ms
  FROM scoped
),
previous_scoped AS (
  SELECT a.status, a.input_tokens, a.output_tokens, a.duration_ms
  FROM ai_classifications a
  JOIN tasks t ON t.id = a.task_id
  WHERE t.owner_id = $1 AND a.created_at >= $7 AND a.created_at < $8
),
previous_totals AS (
  SELECT count(*)::int AS attempts,
  count(*) FILTER (WHERE status = 'success')::int AS succeeded,
  count(*) FILTER (WHERE status = 'repaired')::int AS repaired,
  count(*) FILTER (WHERE status = 'failed')::int AS failed,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens,
  coalesce(round(avg(duration_ms)), 0)::int AS avg_duration_ms,
  coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::int AS p95_duration_ms
  FROM previous_scoped
),
days AS (
  SELECT date_trunc('day', created_at AT TIME ZONE 'UTC')::date AS day,
  count(*)::int AS attempts,
  count(*) FILTER (WHERE status IN ('success', 'repaired'))::int AS answered,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens
  FROM scoped
  GROUP BY 1
),
categories AS (
  SELECT coalesce(category::text, 'uncategorised') AS category,
  count(*)::int AS attempts,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens
  FROM scoped
  GROUP BY 1
  ORDER BY attempts DESC, category
  LIMIT $4
),
entries AS (
  SELECT a.id, a.status, a.category, a.model, a.created_at, a.input_tokens, a.output_tokens, a.duration_ms
  FROM ai_classifications a
  JOIN tasks t ON t.id = a.task_id
  WHERE t.owner_id = $1 AND a.created_at >= $2 AND a.created_at < $3
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT $5
),
tasks_of_the_period AS (
  SELECT count(*)::int AS tasks,
  count(*) FILTER (WHERE status = 'open')::int AS open_tasks,
  count(*) FILTER (WHERE status = 'in_progress')::int AS tasks_in_progress,
  count(*) FILTER (WHERE status IN ('open', 'in_progress') AND archived_at IS NULL)::int AS in_hand_tasks,
  count(*) FILTER (WHERE status = 'done')::int AS tasks_done,
  count(*) FILTER (WHERE priority = 'high')::int AS high_priority,
  count(*) FILTER (WHERE category IS NOT NULL)::int AS classified_tasks,
  count(*) FILTER (WHERE due_at IS NOT NULL)::int AS tasks_with_a_due_date,
  count(*) FILTER (WHERE due_at IS NOT NULL AND due_at < now() AND status <> 'done')::int AS overdue_tasks,
  count(*) FILTER (WHERE archived_at IS NOT NULL)::int AS archived_tasks
  FROM tasks
  WHERE owner_id = $1 AND created_at >= $2 AND created_at < $3
),
late_tasks AS (
  SELECT title, due_at,
    (EXTRACT(EPOCH FROM (now() - due_at)) * 1000)::bigint AS late_by_ms
  FROM tasks
  WHERE owner_id = $1 AND created_at >= $2 AND created_at < $3
    AND due_at IS NOT NULL AND due_at < now() AND status <> 'done'
  ORDER BY due_at ASC
  LIMIT $9
),
tasks_by_day AS (
  SELECT date_trunc('day', created_at AT TIME ZONE 'UTC')::date AS day,
    count(*)::int AS tasks
  FROM tasks
  WHERE owner_id = $1 AND created_at >= $2 AND created_at < $3
  GROUP BY 1
  ORDER BY day
),
tasks_finished_in_the_period AS (
  SELECT count(*)::int AS tasks_finished
  FROM tasks
  WHERE owner_id = $1 AND completed_at >= $2 AND completed_at < $3
),
runs_of_the_period AS (
  SELECT count(*)::int AS runs,
  count(*) FILTER (WHERE state = 'completed')::int AS completed_runs,
  count(*) FILTER (WHERE state = 'failed')::int AS failed_runs,
  count(*) FILTER (WHERE state = 'running')::int AS running_runs,
  coalesce(round(avg(EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000)), 0)::int AS avg_run_ms,
  coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000), 0)::int AS p95_run_ms
  FROM workflow_runs
  WHERE owner_id = $1 AND started_at >= $2 AND started_at < $3
),
failing_nodes AS (
  SELECT s.node_id, count(*)::int AS failures
  FROM workflow_run_steps s
  JOIN workflow_runs r ON r.id = s.run_id
  WHERE r.owner_id = $1 AND r.started_at >= $2 AND r.started_at < $3 AND s.outcome = 'failed'
  GROUP BY s.node_id
  ORDER BY failures DESC, s.node_id
  LIMIT $6
)
SELECT (SELECT row_to_json(totals) FROM totals) AS totals,
(SELECT row_to_json(previous_totals) FROM previous_totals) AS previous,
(SELECT coalesce(json_agg(to_json(days) ORDER BY day), '[]'::json) FROM days) AS breakdown,
(SELECT coalesce(json_agg(to_json(categories)), '[]'::json) FROM categories) AS top_categories,
(SELECT coalesce(json_agg(to_json(entries)), '[]'::json) FROM entries) AS entries,
(SELECT email FROM owner) AS owner_email,
(SELECT row_to_json(tasks_of_the_period) FROM tasks_of_the_period) AS tasks,
(SELECT row_to_json(tasks_finished_in_the_period) FROM tasks_finished_in_the_period) AS tasks_finished,
(SELECT coalesce(json_agg(to_json(tasks_by_day)), '[]'::json) FROM tasks_by_day) AS tasks_by_day,
(SELECT row_to_json(runs_of_the_period) FROM runs_of_the_period) AS runs,
(SELECT coalesce(json_agg(to_json(failing_nodes)), '[]'::json) FROM failing_nodes) AS failing_nodes,
(SELECT coalesce(json_agg(to_json(late_tasks)), '[]'::json) FROM late_tasks) AS late_tasks`,
    parameters: [
      ownerId,
      from,
      to,
      MAXIMUM_REPORT_CATEGORIES,
      MAXIMUM_REPORT_ENTRIES,
      MAXIMUM_REPORT_FAILING_NODES,
      previous.from,
      previous.to,
      MAXIMUM_REPORT_LATE_TASKS,
    ],
  };
}
