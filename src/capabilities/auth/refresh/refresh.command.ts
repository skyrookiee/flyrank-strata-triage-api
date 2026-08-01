import { Command } from '@nestjs/cqrs';
import type { IssuedSession } from '../session';

export class RefreshCommand extends Command<IssuedSession> {
  constructor(public readonly refreshToken: string) {
    super();
  }
}
