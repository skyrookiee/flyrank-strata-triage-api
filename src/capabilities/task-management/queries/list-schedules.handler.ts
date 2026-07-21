import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { ScheduleRepository } from '../jobs/schedule.repository';
import { ListSchedulesQuery } from './list-schedules.query';
import type { Schedule } from '../jobs/job-schedule';

@QueryHandler(ListSchedulesQuery)
export class ListSchedulesHandler implements IQueryHandler<ListSchedulesQuery, readonly Schedule[]> {
  constructor(private readonly schedules: ScheduleRepository) {}

  execute(query: ListSchedulesQuery): Promise<readonly Schedule[]> {
    return this.schedules.list(query.ownerId);
  }
}
