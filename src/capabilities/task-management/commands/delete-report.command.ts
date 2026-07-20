import { Command } from '@nestjs/cqrs';

export class DeleteReportCommand extends Command<void> {
  constructor(
    public readonly ownerId: string,
    public readonly reportId: string,
  ) {
    super();
  }
}
