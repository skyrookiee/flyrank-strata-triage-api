import { Command } from '@nestjs/cqrs';
import type { AccountIdentity } from './account-identity';

export class RegisterAccountCommand extends Command<AccountIdentity> {
  constructor(
    public readonly email: string,
    public readonly password: string,
  ) {
    super();
  }
}
