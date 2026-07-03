import { Command } from '@nestjs/cqrs';
import type { IssuedToken } from '../tokens/token.service';

export class LoginCommand extends Command<IssuedToken> {
  constructor(
    public readonly email: string,
    public readonly password: string,
  ) {
    super();
  }
}
