import { Command } from '@nestjs/cqrs';
import type { Schedule } from '../jobs/job-schedule';

export class CreateScheduleCommand extends Command<Schedule> {
  constructor(
    public readonly ownerId: string,
    public readonly name: string,
    public readonly intervalMinutes: number,
  ) {
    super();
  }
}
