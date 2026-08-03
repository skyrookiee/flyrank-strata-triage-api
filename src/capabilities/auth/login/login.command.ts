import { Command } from '@nestjs/cqrs';
import type { IssuedSession } from '../session';

export class LoginCommand extends Command<IssuedSession> {
  constructor(
    public readonly email: string,
    public readonly password: string,
    public readonly ip: string = 'unknown',
  ) {
    super();
  }
}
