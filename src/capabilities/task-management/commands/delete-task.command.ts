import { Command } from '@nestjs/cqrs';

export class DeleteTaskCommand extends Command<number> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
  ) {
    super();
  }
}
