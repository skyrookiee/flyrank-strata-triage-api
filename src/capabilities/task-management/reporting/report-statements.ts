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

   
                                                 
  
                                                                                
                                                                               
                     
  
                                                                              
                                                                             
                                                  
  
                                                                         
                                                                             
                                         
  
                                                                            
                                                
   
export function buildReportAggregateStatement(ownerId: string, from: Date, to: Date): ReportStatement {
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
)
SELECT (SELECT row_to_json(totals) FROM totals) AS totals,
(SELECT coalesce(json_agg(to_json(days) ORDER BY day), '[]'::json) FROM days) AS breakdown,
(SELECT coalesce(json_agg(to_json(categories)), '[]'::json) FROM categories) AS top_categories,
(SELECT coalesce(json_agg(to_json(entries)), '[]'::json) FROM entries) AS entries,
(SELECT email FROM owner) AS owner_email`,
    parameters: [ownerId, from, to, MAXIMUM_REPORT_CATEGORIES, MAXIMUM_REPORT_ENTRIES],
  };
}
