import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { QueryFailedError } from 'typeorm';
import { EmailAlreadyRegisteredError } from '../../service-runtime/errors/service-error';
import { PasswordService } from '../password/password.service';
import { normaliseEmailAddress } from './email-address';
import type { RegisteredAccount } from './registered-account';
import { RegisterAccountCommand } from './registration.command';
import { UserRepository } from './user.repository';

const DUPLICATE_VIOLATION = '23505';
const ADDRESS_CONSTRAINT = 'users_email_lower_key';

function isDuplicateAddress(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }
  const driverError = (error as { driverError?: unknown }).driverError;

  if (typeof driverError !== 'object' || driverError === null) {
    return false;
  }
  const { code, constraint } = driverError as { code?: unknown; constraint?: unknown };

  return code === DUPLICATE_VIOLATION && constraint === ADDRESS_CONSTRAINT;
}

@CommandHandler(RegisterAccountCommand)
export class RegisterAccountHandler implements ICommandHandler<RegisterAccountCommand, RegisteredAccount> {
  constructor(
    private readonly accounts: UserRepository,
    private readonly passwords: PasswordService,
  ) {}

  async execute(command: RegisterAccountCommand): Promise<RegisteredAccount> {
    const email = normaliseEmailAddress(command.email);
    const passwordHash = await this.passwords.hash(command.password);

    try {
      const account = await this.accounts.insert(email, passwordHash);

      return { id: account.id, email: account.email, createdAt: account.createdAt };
    } catch (error) {
      if (isDuplicateAddress(error)) {
        throw new EmailAlreadyRegisteredError();
      }
      throw error;
    }
  }
}
