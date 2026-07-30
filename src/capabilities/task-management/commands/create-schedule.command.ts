import { Command } from '@nestjs/cqrs';
import type { Schedule, ScheduleDelivery } from '../jobs/job-schedule';

export class CreateScheduleCommand extends Command<Schedule> {
  constructor(
    public readonly ownerId: string,
    public readonly name: string,
    public readonly intervalMinutes: number | null,
    public readonly cron: string | null = null,
    public readonly deliver: ScheduleDelivery = 'none',
  ) {
    super();
  }
}
