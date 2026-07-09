import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { ScheduleFire } from './job-schedule';
import { JobRepository } from './job.repository';

const SCHEDULES_PER_LOOK = 10;

interface ScheduleRow {
  readonly id: string;
  readonly owner_id: string;
  readonly name: string;
  readonly interval_minutes: number;
  readonly due_at: Date;
}

interface FireRow {
  readonly id: string;
  readonly schedule_id: string;
  readonly job_id: string | null;
  readonly due_at: Date;
  readonly fired_at: Date;
  readonly late: boolean;
}

@Injectable()
export class ScheduleRepository {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jobs: JobRepository,
  ) {}

     
                                                                            
    
                                                                              
                                                                             
                                                                             
                                                                        
    
                                                                             
                                                                            
     
  async fireDue(startedAt: Date, maxAttempts: number): Promise<readonly ScheduleFire[]> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<ScheduleRow[]>(
        `WITH due AS (
             SELECT id, owner_id, interval_minutes, next_fire_at
               FROM job_schedules
              WHERE next_fire_at <= now()
              ORDER BY next_fire_at
              FOR UPDATE SKIP LOCKED
              LIMIT ${SCHEDULES_PER_LOOK}
         ), fired AS (
             UPDATE job_schedules s
                SET next_fire_at = s.next_fire_at + make_interval(mins => s.interval_minutes)
               FROM due
              WHERE s.id = due.id
             RETURNING s.id, s.owner_id, s.name, s.interval_minutes, due.next_fire_at AS due_at
         )
         SELECT id, owner_id, name, interval_minutes, due_at FROM fired`,
      );

      const fires: ScheduleFire[] = [];

      for (const row of rows) {
        const job = await this.jobs.enqueue(
          row.owner_id,
          'report',
          { kind: 'usage', force: false },
          maxAttempts,
          manager,
        );

        const written = await manager.query<FireRow[]>(
          `INSERT INTO job_schedule_fires (schedule_id, job_id, due_at, fired_at, late)
           VALUES ($1, $2, $3, now(), $4)
           RETURNING id, schedule_id, job_id, due_at, fired_at, late`,
          [row.id, job.id, row.due_at, row.due_at < startedAt],
        );

        const fire = written[0];

        if (fire === undefined) {
          throw new Error('the database returned no row for the fire it recorded');
        }

        fires.push(toFire(fire));
      }

      return fires;
    });
  }

  async firesOf(scheduleId: string): Promise<readonly ScheduleFire[]> {
    const rows = await this.dataSource.query<FireRow[]>(
      `SELECT id, schedule_id, job_id, due_at, fired_at, late
         FROM job_schedule_fires
        WHERE schedule_id = $1
        ORDER BY fired_at DESC, id DESC`,
      [scheduleId],
    );

    return rows.map(toFire);
  }
}

function toFire(row: FireRow): ScheduleFire {
  return {
    id: row.id,
    scheduleId: row.schedule_id,
    jobId: row.job_id,
    dueAt: row.due_at,
    firedAt: row.fired_at,
    late: row.late,
  };
}
