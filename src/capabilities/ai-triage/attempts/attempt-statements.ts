import type { AttemptValues } from './attempt-mapping';
import { ATTEMPT_COLUMNS } from './attempt-mapping';

export interface AttemptStatement {
  readonly sql: string;
  readonly parameters: unknown[];
}

export function buildAttemptInsertStatement(taskId: string, values: AttemptValues): AttemptStatement {
  return {
    sql: `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, suggested_labels, failure_reason, model, prompt_version, provider_request_id, input_tokens, output_tokens, duration_ms, repair_count) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING ${ATTEMPT_COLUMNS}`,
    parameters: [
      taskId,
      values.status,
      values.category,
      values.priority,
      values.confidence,
      values.reason,
      values.suggested_labels,
      values.failure_reason,
      values.model,
      values.prompt_version,
      values.provider_request_id,
      values.input_tokens,
      values.output_tokens,
      values.duration_ms,
      values.repair_count,
    ],
  };
}

export function buildAttemptHistoryStatement(taskId: string): AttemptStatement {
  return {
    sql: `SELECT ${ATTEMPT_COLUMNS} FROM ai_classifications WHERE task_id = $1 ORDER BY created_at DESC, id`,
    parameters: [taskId],
  };
}

   
                                                        
  
                                                                                
                                                                               
                                                                                
  
                                                                              
                                                                                
                                                      
  
                                                                               
                                                                             
                                                                      
                                            
   
export function buildUsageAggregateStatement(ownerId: string, from: Date, to: Date): AttemptStatement {
  return {
    sql: `SELECT count(*)::int AS attempts, count(*) FILTER (WHERE a.status = 'success')::int AS succeeded, count(*) FILTER (WHERE a.status = 'repaired')::int AS repaired, count(*) FILTER (WHERE a.status = 'failed')::int AS failed, coalesce(sum(a.input_tokens), 0)::int AS input_tokens, coalesce(sum(a.output_tokens), 0)::int AS output_tokens, coalesce(round(avg(a.duration_ms)), 0)::int AS avg_duration_ms, coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY a.duration_ms), 0)::int AS p95_duration_ms FROM ai_classifications a JOIN tasks t ON t.id = a.task_id WHERE t.owner_id = $1 AND a.created_at >= $2 AND a.created_at < $3`,
    parameters: [ownerId, from, to],
  };
}
