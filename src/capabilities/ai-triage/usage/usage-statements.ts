export interface UsageKindRow {
  readonly kind: 'classification' | 'decision' | 'combined';
  readonly attempts: number;
  readonly succeeded: number;
  readonly repaired: number;
  readonly failed: number;
  readonly input_tokens: number;
  readonly output_tokens: number;
  readonly avg_duration_ms: number;
  readonly p95_duration_ms: number;
}

export interface UsageKindStatement {
  readonly sql: string;
  readonly parameters: unknown[];
}

   
                                                                          
  
                                                                            
                                                                            
                                                                           
                                                                           
            
  
                                                                           
                                            
  
                                                                            
                                                               
   
export function buildKindUsageStatement(ownerId: string, from: Date, to: Date): UsageKindStatement {
  return {
    sql: `WITH calls AS (
      SELECT 'classification'::text AS kind, c.status::text AS status, c.input_tokens, c.output_tokens, c.duration_ms, c.created_at, t.owner_id
        FROM ai_classifications c
        JOIN tasks t ON t.id = c.task_id
      UNION ALL
      SELECT 'decision'::text AS kind, d.status::text AS status, d.input_tokens, d.output_tokens, d.duration_ms, d.created_at, d.owner_id
        FROM ai_decisions d
    )
    SELECT coalesce(kind, 'combined') AS kind, count(*)::int AS attempts, count(*) FILTER (WHERE status = 'success')::int AS succeeded, count(*) FILTER (WHERE status = 'repaired')::int AS repaired, count(*) FILTER (WHERE status = 'failed')::int AS failed, coalesce(sum(input_tokens), 0)::int AS input_tokens, coalesce(sum(output_tokens), 0)::int AS output_tokens, coalesce(round(avg(duration_ms)), 0)::int AS avg_duration_ms, coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::int AS p95_duration_ms
    FROM calls
    WHERE owner_id = $1 AND created_at >= $2 AND created_at < $3
    GROUP BY GROUPING SETS ((kind), ())`,
    parameters: [ownerId, from, to],
  };
}
