import { API_PREFIX } from '../../service-runtime/service-identity';
import type { Schedule, ScheduleFire } from './job-schedule';

export interface ScheduleResponseBody {
  readonly id: string;
  readonly name: string;
  readonly intervalMinutes: number | null;
  readonly cron: string | null;
  readonly nextFireAt: string;
  readonly createdAt: string;
}

export function toScheduleResponse(schedule: Schedule): ScheduleResponseBody {
  return {
    id: schedule.id,
    name: schedule.name,
    intervalMinutes: schedule.intervalMinutes,
    cron: schedule.cron,
    nextFireAt: schedule.nextFireAt.toISOString(),
    createdAt: schedule.createdAt.toISOString(),
  };
}

export interface ScheduleFireResponseBody {
  readonly id: string;
  readonly jobId: string | null;
  readonly dueAt: string;
  readonly firedAt: string;
  readonly late: boolean;
}

export function toScheduleFireResponse(fire: ScheduleFire): ScheduleFireResponseBody {
  return {
    id: fire.id,
    jobId: fire.jobId,
    dueAt: fire.dueAt.toISOString(),
    firedAt: fire.firedAt.toISOString(),
    late: fire.late,
  };
}

export function scheduleLocation(scheduleId: string): string {
  return `/${API_PREFIX}/job-schedules/${scheduleId}`;
}
