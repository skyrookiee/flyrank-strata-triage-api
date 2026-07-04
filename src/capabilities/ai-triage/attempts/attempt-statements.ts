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
