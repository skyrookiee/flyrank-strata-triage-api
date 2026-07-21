import { Command } from '@nestjs/cqrs';

export class DeleteScheduleCommand extends Command<void> {
  constructor(
    public readonly ownerId: string,
    public readonly scheduleId: string,
  ) {
    super();
  }
}
