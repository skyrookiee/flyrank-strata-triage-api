import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { RunState, RunStep, WorkflowRun } from '../domain/workflow-run';
import { WORKFLOW_RUN_COLUMNS, WORKFLOW_RUN_STEP_COLUMNS, toRunStep, toWorkflowRun } from './workflow-run-mapping';
import type { WorkflowRunRow, WorkflowRunStepRow } from './workflow-run-mapping';

@Injectable()
export class WorkflowRunRepository {
  constructor(private readonly dataSource: DataSource) {}

  async start(ownerId: string, workflowId: string, taskId: string): Promise<WorkflowRun> {
    const statement = `INSERT INTO workflow_runs (owner_id, workflow_id, task_id, state) VALUES ($1, $2, $3, 'pending') RETURNING ${WORKFLOW_RUN_COLUMNS}`;
    const rows = await this.dataSource.query<WorkflowRunRow[]>(statement, [ownerId, workflowId, taskId]);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the started run');
    }

    return toWorkflowRun(row, []);
  }

  async recordStep(runId: string, step: RunStep): Promise<void> {
    const statement = `INSERT INTO workflow_run_steps (run_id, position, node_id, answer, outcome, failure_reason, elapsed_ms, attempts) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`;
    const parameters = [
      runId,
      step.position,
      step.nodeId,
      step.answer,
      step.outcome,
      step.failureReason,
      step.elapsedMs,
      step.attempts,
    ];

    await this.dataSource.query(statement, parameters);
  }

  async finish(runId: string, state: RunState): Promise<WorkflowRun> {
    const statement = `WITH finished AS (UPDATE workflow_runs SET state = $2, finished_at = now() WHERE id = $1 RETURNING ${WORKFLOW_RUN_COLUMNS}) SELECT * FROM finished`;
    const rows = await this.dataSource.query<WorkflowRunRow[]>(statement, [runId, state]);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the finished run');
    }

    return toWorkflowRun(row, await this.stepsOf(runId));
  }

     
                                            
    
                                                                          
                                                                          
                                                                            
     
  async findByIdOnly(runId: string): Promise<WorkflowRun | null> {
    const rows = await this.dataSource.query<WorkflowRunRow[]>(
      `SELECT ${WORKFLOW_RUN_COLUMNS} FROM workflow_runs WHERE id = $1`,
      [runId],
    );
    const row = rows[0];

    if (row === undefined) {
      return null;
    }

    return toWorkflowRun(row, await this.stepsOf(runId));
  }

     
                                                                  
    
                                                                         
                                                                         
                                                                            
               
     
  async claim(runId: string): Promise<boolean> {
    const [rows] = await this.dataSource.query<[{ id: string }[], number]>(
      `UPDATE workflow_runs SET state = 'running' WHERE id = $1 AND state IN ('pending', 'running') RETURNING id`,
      [runId],
    );

    return rows.length > 0;
  }

  async findById(ownerId: string, workflowId: string, runId: string): Promise<WorkflowRun | null> {
    const rows = await this.dataSource.query<WorkflowRunRow[]>(
      `SELECT ${WORKFLOW_RUN_COLUMNS} FROM workflow_runs WHERE id = $1 AND owner_id = $2 AND workflow_id = $3`,
      [runId, ownerId, workflowId],
    );
    const row = rows[0];

    if (row === undefined) {
      return null;
    }

    return toWorkflowRun(row, await this.stepsOf(runId));
  }

  private async stepsOf(runId: string): Promise<readonly RunStep[]> {
    const rows = await this.dataSource.query<WorkflowRunStepRow[]>(
      `SELECT ${WORKFLOW_RUN_STEP_COLUMNS} FROM workflow_run_steps WHERE run_id = $1 ORDER BY position`,
      [runId],
    );

    return rows.map(toRunStep);
  }
}
