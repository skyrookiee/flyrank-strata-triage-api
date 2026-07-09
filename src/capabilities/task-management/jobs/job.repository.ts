import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { Job, JobPayload, JobResult, JobStep } from './job';
import type { JobRow, JobStepRow } from './job-mapping';
import { JOB_COLUMNS, JOB_COLUMN_LIST, toJob, toJobStep } from './job-mapping';

const ATTEMPTS_SPENT = 'the worker that held the job did not finish it, and the attempts are spent';

@Injectable()
export class JobRepository {
  constructor(private readonly dataSource: DataSource) {}

  async enqueue(
    ownerId: string,
    name: string,
    payload: JobPayload,
    maxAttempts: number,
    manager?: EntityManager,
  ): Promise<Job> {
    const statement = `INSERT INTO background_jobs (owner_id, name, payload, state, max_attempts, created_at)
       VALUES ($1, $2, $3, 'pending', $4, now())
       RETURNING ${JOB_COLUMN_LIST}`;
    const parameters = [ownerId, name, JSON.stringify(payload), maxAttempts];

    const rows =
      manager === undefined
        ? await this.dataSource.query<JobRow[]>(statement, parameters)
        : await manager.query<JobRow[]>(statement, parameters);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the job it accepted');
    }

    return toJob(row);
  }

  async findById(ownerId: string, id: string): Promise<Job | null> {
    const rows = await this.dataSource.query<JobRow[]>(
      `SELECT ${JOB_COLUMN_LIST} FROM background_jobs WHERE owner_id = $1 AND id = $2`,
      [ownerId, id],
    );
    const row = rows[0];

    if (row === undefined) {
      return null;
    }

    return toJob(row, await this.stepsOf(id));
  }

     
                                                                   
    
                                                                               
                                                                               
                                                                               
                      
    
                                                                           
                                                                               
                                                                             
                                                                               
     
  async lease(leaseOwner: string, leaseSeconds: number): Promise<Job | null> {
    const columns = JOB_COLUMNS.map((column) => `j.${column}`).join(', ');
    const rows = await this.dataSource.query<JobRow[]>(
      `WITH spent AS (
           UPDATE background_jobs
              SET state           = 'failed',
                  failure_reason  = $3,
                  completed_at     = now(),
                  lease_owner      = NULL,
                  lease_expires_at = NULL
             FROM (SELECT id
                     FROM background_jobs
                    WHERE state = 'running' AND lease_expires_at < now() AND attempts >= max_attempts
                    FOR UPDATE SKIP LOCKED) AS exhausted
            WHERE background_jobs.id = exhausted.id
            RETURNING background_jobs.id
       ), candidate AS (
           SELECT id
             FROM background_jobs
            WHERE attempts < max_attempts
              AND ((state = 'pending' AND available_at <= now())
                OR (state = 'running' AND lease_expires_at < now()))
            ORDER BY available_at, created_at
            FOR UPDATE SKIP LOCKED
            LIMIT 1
       ), taken AS (
           UPDATE background_jobs j
              SET state           = 'running',
                  lease_owner      = $1,
                  lease_expires_at = now() + make_interval(secs => $2),
                  attempts         = j.attempts + 1,
                  started_at       = COALESCE(j.started_at, now())
             FROM candidate c
            WHERE j.id = c.id
           RETURNING ${columns}
       )
       SELECT ${JOB_COLUMN_LIST} FROM taken`,
      [leaseOwner, leaseSeconds, ATTEMPTS_SPENT],
    );
    const row = rows[0];

    if (row === undefined) {
      return null;
    }

    return toJob(row, await this.stepsOf(row.id));
  }

  async complete(id: string, result: JobResult): Promise<void> {
    await this.dataSource.query(
      `UPDATE background_jobs
          SET state = 'done', result = $2, completed_at = now(), lease_owner = NULL, lease_expires_at = NULL
        WHERE id = $1`,
      [id, JSON.stringify(result)],
    );
  }

  async fail(id: string, reason: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE background_jobs
          SET state = 'failed', failure_reason = $2, completed_at = now(), lease_owner = NULL, lease_expires_at = NULL
        WHERE id = $1`,
      [id, reason.slice(0, 200)],
    );
  }

  async retry(id: string, delayMs: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE background_jobs
          SET state = 'pending',
              available_at = now() + ($2::bigint * interval '1 millisecond'),
              failure_reason = NULL,
              lease_owner = NULL,
              lease_expires_at = NULL
        WHERE id = $1`,
      [id, delayMs],
    );
  }

     
                                                                     
    
                                                                        
                                                                                
                                                                            
                                                                            
                                                                             
     
  async beginStep(jobId: string, position: number, name: string): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO background_job_steps (job_id, position, name, state, started_at)
       VALUES ($1, $2, $3, 'running', now())
       ON CONFLICT (job_id, position) DO UPDATE
          SET state = 'running', failure_reason = NULL, output = NULL, started_at = now(), finished_at = NULL
        WHERE background_job_steps.state <> 'done'`,
      [jobId, position, name],
    );
  }

  async completeStep(jobId: string, position: number, output: unknown): Promise<void> {
    await this.dataSource.query(
      `UPDATE background_job_steps
          SET state = 'done', output = $3, finished_at = now()
        WHERE job_id = $1 AND position = $2`,
      [jobId, position, JSON.stringify(output ?? null)],
    );
  }

  async failStep(jobId: string, position: number, reason: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE background_job_steps
          SET state = 'failed', failure_reason = $3, finished_at = now()
        WHERE job_id = $1 AND position = $2`,
      [jobId, position, reason.slice(0, 200)],
    );
  }

  async stepsOf(jobId: string): Promise<JobStep[]> {
    const rows = await this.dataSource.query<JobStepRow[]>(
      `SELECT position, name, state, output, failure_reason, started_at, finished_at
         FROM background_job_steps
        WHERE job_id = $1
        ORDER BY position`,
      [jobId],
    );

    return rows.map(toJobStep);
  }
}
