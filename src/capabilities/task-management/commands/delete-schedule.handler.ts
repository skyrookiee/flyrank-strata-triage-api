import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { ScheduleNotFoundError } from '../../service-runtime/errors/service-error';
import { isScheduleIdentifier } from '../jobs/schedule-identifier';
import { ScheduleRepository } from '../jobs/schedule.repository';
import { DeleteScheduleCommand } from './delete-schedule.command';

@CommandHandler(DeleteScheduleCommand)
export class DeleteScheduleHandler implements ICommandHandler<DeleteScheduleCommand, void> {
  constructor(private readonly schedules: ScheduleRepository) {}

  async execute(command: DeleteScheduleCommand): Promise<void> {
    if (!isScheduleIdentifier(command.scheduleId)) {
      throw new ScheduleNotFoundError();
    }

    const removed = await this.schedules.remove(command.ownerId, command.scheduleId);

    if (!removed) {
      throw new ScheduleNotFoundError();
    }
  }
}
