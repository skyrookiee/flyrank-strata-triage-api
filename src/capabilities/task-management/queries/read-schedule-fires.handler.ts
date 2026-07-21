import { QueryHandler } from '@nestjs/cqrs';
import type { IQueryHandler } from '@nestjs/cqrs';
import { ScheduleNotFoundError } from '../../service-runtime/errors/service-error';
import { isScheduleIdentifier } from '../jobs/schedule-identifier';
import { ScheduleRepository } from '../jobs/schedule.repository';
import { ReadScheduleFiresQuery } from './read-schedule-fires.query';
import type { ScheduleFire } from '../jobs/job-schedule';

@QueryHandler(ReadScheduleFiresQuery)
export class ReadScheduleFiresHandler implements IQueryHandler<ReadScheduleFiresQuery, readonly ScheduleFire[]> {
  constructor(private readonly schedules: ScheduleRepository) {}

  async execute(query: ReadScheduleFiresQuery): Promise<readonly ScheduleFire[]> {
    if (!isScheduleIdentifier(query.scheduleId)) {
      throw new ScheduleNotFoundError();
    }

    const schedule = await this.schedules.findById(query.ownerId, query.scheduleId);

    if (schedule === null) {
      throw new ScheduleNotFoundError();
    }

    return this.schedules.firesOf(query.scheduleId);
  }
}
