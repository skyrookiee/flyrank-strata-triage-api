import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { ScheduleRepository } from '../jobs/schedule.repository';
import { CreateScheduleCommand } from './create-schedule.command';
import type { Schedule } from '../jobs/job-schedule';

@CommandHandler(CreateScheduleCommand)
export class CreateScheduleHandler implements ICommandHandler<CreateScheduleCommand, Schedule> {
  constructor(private readonly schedules: ScheduleRepository) {}

  execute(command: CreateScheduleCommand): Promise<Schedule> {
    return this.schedules.create(command.ownerId, command.name, command.intervalMinutes, command.cron, command.deliver);
  }
}
