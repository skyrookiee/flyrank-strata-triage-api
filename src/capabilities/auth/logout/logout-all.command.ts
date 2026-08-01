import { Command } from '@nestjs/cqrs';

export class LogoutAllCommand extends Command<void> {
  constructor(public readonly ownerId: string) {
    super();
  }
}
