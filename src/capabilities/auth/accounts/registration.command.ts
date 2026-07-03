import { Command } from '@nestjs/cqrs';
import type { RegisteredAccount } from './registered-account';

export class RegisterAccountCommand extends Command<RegisteredAccount> {
  constructor(
    public readonly email: string,
    public readonly password: string,
  ) {
    super();
  }
}
