import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Schedule, ScheduleDelivery, ScheduleFire } from './job-schedule';
import { JobRepository } from './job.repository';
import { nextFire, parseCron } from './cron';

const SCHEDULES_PER_LOOK = 10;

interface ScheduleRow {
  readonly id: string;
  readonly owner_id: string;
  readonly name: string;
  readonly interval_minutes: number | null;
  readonly cron: string | null;
  readonly deliver: string;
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

     
                                         
    
                                                                           
                                                                      
     
  async create(
    ownerId: string,
    name: string,
    intervalMinutes: number | null,
    cron: string | null = null,
    deliver: ScheduleDelivery = 'none',
  ): Promise<Schedule> {
    const rows = await this.dataSource.query<ScheduleRow[]>(
      `INSERT INTO job_schedules (owner_id, name, interval_minutes, cron, deliver, next_fire_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, owner_id, name, interval_minutes, cron, deliver, next_fire_at, created_at`,
      [ownerId, name, intervalMinutes, cron, deliver, this.firstFire(intervalMinutes, cron)],
    );
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the schedule it made');
    }

    return toSchedule(row);
  }

  async list(ownerId: string): Promise<readonly Schedule[]> {
    const rows = await this.dataSource.query<ScheduleRow[]>(
      `SELECT id, owner_id, name, interval_minutes, cron, deliver, next_fire_at, created_at
         FROM job_schedules
        WHERE owner_id = $1
        ORDER BY created_at DESC, id DESC`,
      [ownerId],
    );

    return rows.map(toSchedule);
  }

  async findById(ownerId: string, id: string): Promise<Schedule | null> {
    const rows = await this.dataSource.query<ScheduleRow[]>(
      `SELECT id, owner_id, name, interval_minutes, cron, deliver, next_fire_at, created_at
         FROM job_schedules
        WHERE owner_id = $1 AND id = $2`,
      [ownerId, id],
    );
    const row = rows[0];

    return row === undefined ? null : toSchedule(row);
  }

  async remove(ownerId: string, id: string): Promise<boolean> {
    const [rows] = await this.dataSource.query<[{ id: string }[], number]>(
      'DELETE FROM job_schedules WHERE owner_id = $1 AND id = $2 RETURNING id',
      [ownerId, id],
    );

    return rows.length > 0;
  }

     
                                                                            
    
                                                                              
                                                                             
                                                                             
                                                                        
    
                                                                             
                                                                            
     
  async fireDue(startedAt: Date, maxAttempts: number): Promise<readonly ScheduleFire[]> {
    return this.dataSource.transaction(async (manager) => {
      const rows = await manager.query<FiredScheduleRow[]>(
        `SELECT id, owner_id, name, interval_minutes, cron, deliver, next_fire_at AS due_at
           FROM job_schedules
          WHERE next_fire_at <= now()
          ORDER BY next_fire_at
          FOR UPDATE SKIP LOCKED
          LIMIT ${SCHEDULES_PER_LOOK}`,
      );

      const fires: ScheduleFire[] = [];

      for (const row of rows) {
        await manager.query('UPDATE job_schedules SET next_fire_at = $2 WHERE id = $1', [
          row.id,
          this.nextFireOf(row.interval_minutes, row.cron, row.due_at),
        ]);

        const job = await this.jobs.enqueue(
          row.owner_id,
          'report',
          {
            kind: 'usage',
            force: false,
            ...(row.deliver === 'email' ? { deliver: 'email' as const } : {}),
          },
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

     
                                                   
    
                                                                          
                                                                        
                                                  
     
  private firstFire(intervalMinutes: number | null, cron: string | null): Date {
    if (intervalMinutes !== null) {
      return new Date(Date.now() + intervalMinutes * 60_000);
    }

    return this.nextFireOf(null, cron, new Date());
  }

     
                                                              
    
                                                                             
                                                                          
                                         
     
  private nextFireOf(intervalMinutes: number | null, cron: string | null, dueAt: Date): Date {
    if (intervalMinutes !== null) {
      return new Date(dueAt.getTime() + intervalMinutes * 60_000);
    }

    const expression = parseCron(cron ?? '');
    const next = expression === null ? null : nextFire(expression, dueAt);

    if (next === null) {
      throw new Error('the schedule names a clock that never fires');
    }

    return next;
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
    cron: row.cron,
    deliver: row.deliver === 'email' ? 'email' : 'none',
    nextFireAt: row.next_fire_at,
    createdAt: row.created_at,
  };
}
