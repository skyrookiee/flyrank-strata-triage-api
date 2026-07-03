import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { normaliseEmailAddress } from '../accounts/email-address';
import { UserRepository } from '../accounts/user.repository';
import { PasswordService } from '../password/password.service';
import { TokenService } from '../tokens/token.service';
import type { IssuedToken } from '../tokens/token.service';
import { InvalidCredentialsError } from '../../service-runtime/errors/service-error';
import { LoginCommand } from './login.command';

@CommandHandler(LoginCommand)
export class LoginHandler implements ICommandHandler<LoginCommand, IssuedToken> {
  constructor(
    private readonly accounts: UserRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
  ) {}

  async execute(command: LoginCommand): Promise<IssuedToken> {
    const account = await this.accounts.findByEmailAddress(normaliseEmailAddress(command.email));

    if (account === null) {
      await this.passwords.dummyVerify(command.password);
      throw new InvalidCredentialsError();
    }

    if (!(await this.passwords.verify(command.password, account.passwordHash))) {
      throw new InvalidCredentialsError();
    }

    return this.tokens.issue({ id: account.id, email: account.email });
  }
}
