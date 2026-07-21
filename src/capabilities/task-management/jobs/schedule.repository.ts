import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Schedule, ScheduleFire } from './job-schedule';
import { JobRepository } from './job.repository';

const SCHEDULES_PER_LOOK = 10;

interface ScheduleRow {
  readonly id: string;
  readonly owner_id: string;
  readonly name: string;
  readonly interval_minutes: number;
  readonly next_fire_at: Date;
  readonly created_at: Date;
}

interface FiredScheduleRow extends ScheduleRow {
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

     
                                         
    
                                                                           
                                                                      
     
  async create(ownerId: string, name: string, intervalMinutes: number): Promise<Schedule> {
    const rows = await this.dataSource.query<ScheduleRow[]>(
      `INSERT INTO job_schedules (owner_id, name, interval_minutes, next_fire_at)
       VALUES ($1, $2, $3, now() + make_interval(mins => $3))
       RETURNING id, owner_id, name, interval_minutes, next_fire_at, created_at`,
      [ownerId, name, intervalMinutes],
    );
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the schedule it made');
    }

    return toSchedule(row);
  }

  async list(ownerId: string): Promise<readonly Schedule[]> {
    const rows = await this.dataSource.query<ScheduleRow[]>(
      `SELECT id, owner_id, name, interval_minutes, next_fire_at, created_at
         FROM job_schedules
        WHERE owner_id = $1
        ORDER BY created_at DESC, id DESC`,
      [ownerId],
    );

    return rows.map(toSchedule);
  }

  async findById(ownerId: string, id: string): Promise<Schedule | null> {
    const rows = await this.dataSource.query<ScheduleRow[]>(
      `SELECT id, owner_id, name, interval_minutes, next_fire_at, created_at
         FROM job_schedules
        WHERE owner_id = $1 AND id = $2`,
      [ownerId, id],
    );
    const row = rows[0];

    return row === undefined ? null : toSchedule(row);
  }

  async remove(ownerId: string, id: string): Promise<boolean> {
    const rows = await this.dataSource.query<{ id: string }[]>(
      'DELETE FROM job_schedules WHERE owner_id = $1 AND id = $2 RETURNING id',
      [ownerId, id],
    );

    return rows.length > 0;
  }

     
                                                                            
    
                                                                              
                                                                             
                                                                             
                                                                        
    
                                                                             
                                                                            
     
  async fireDue(startedAt: Date, maxAttempts: number): Promise<readonly ScheduleFire[]> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<FiredScheduleRow[]>(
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

function toSchedule(row: ScheduleRow): Schedule {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    intervalMinutes: row.interval_minutes,
    nextFireAt: row.next_fire_at,
    createdAt: row.created_at,
  };
}
