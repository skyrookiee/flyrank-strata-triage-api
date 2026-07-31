import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { DecisionOutcome } from './decision-outcome';

export interface DecisionRecord {
  readonly id: string;
  readonly ownerId: string;
  readonly taskId: string;
  readonly workflowRunId: string | null;
  readonly nodeId: string;
  readonly promptVersion: string;
  readonly model: string;
  readonly decision: 'YES' | 'NO' | null;
  readonly status: 'success' | 'failed';
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly durationMs: number;
  readonly failureReason: string | null;
  readonly createdAt: Date;
}

export interface RecordDecision {
  readonly ownerId: string;
  readonly taskId: string;
  readonly workflowRunId: string;
  readonly nodeId: string;
  readonly outcome: DecisionOutcome;
  readonly failureReason?: string;
}

interface DecisionRow {
  readonly id: string;
  readonly owner_id: string;
  readonly task_id: string;
  readonly workflow_run_id: string | null;
  readonly node_id: string;
  readonly prompt_version: string;
  readonly model: string;
  readonly decision: 'YES' | 'NO' | null;
  readonly status: 'success' | 'failed';
  readonly input_tokens: number | null;
  readonly output_tokens: number | null;
  readonly duration_ms: number;
  readonly failure_reason: string | null;
  readonly created_at: Date;
}

const DECISION_COLUMNS =
  'id, owner_id, task_id, workflow_run_id, node_id, prompt_version, model, decision, status, input_tokens, output_tokens, duration_ms, failure_reason, created_at';

@Injectable()
export class DecisionStore {
  constructor(private readonly dataSource: DataSource) {}

     
                                                         
    
                                                                              
                                                                            
                                                                              
                                                                            
                                                           
     
  async record(record: RecordDecision): Promise<DecisionRecord> {
    const success = record.outcome.status === 'success';
    const statement = `INSERT INTO ai_decisions (owner_id, task_id, workflow_run_id, node_id, prompt_version, model, decision, status, input_tokens, output_tokens, duration_ms, failure_reason) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING ${DECISION_COLUMNS}`;
    const rows = await this.dataSource.query<DecisionRow[]>(statement, [
      record.ownerId,
      record.taskId,
      record.workflowRunId,
      record.nodeId,
      record.outcome.promptVersion,
      record.outcome.model,
      success ? record.outcome.decision : null,
      success ? 'success' : 'failed',
      record.outcome.inputTokens ?? null,
      record.outcome.outputTokens ?? null,
      record.outcome.durationMs,
      success ? null : (record.failureReason ?? 'ai_invalid_output'),
    ]);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the recorded decision');
    }

    return toDecision(row);
  }

  async ofRun(runId: string): Promise<readonly DecisionRecord[]> {
    const rows = await this.dataSource.query<DecisionRow[]>(
      `SELECT ${DECISION_COLUMNS} FROM ai_decisions WHERE workflow_run_id = $1 ORDER BY created_at, id`,
      [runId],
    );

    return rows.map(toDecision);
  }
}

function toDecision(row: DecisionRow): DecisionRecord {
  return {
    id: row.id,
    ownerId: row.owner_id,
    taskId: row.task_id,
    workflowRunId: row.workflow_run_id,
    nodeId: row.node_id,
    promptVersion: row.prompt_version,
    model: row.model,
    decision: row.decision,
    status: row.status,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    durationMs: row.duration_ms,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
  };
}
