import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UserRepository } from '../accounts/user.repository';
import { RefreshTokenService } from '../tokens/refresh-token.service';
import { TokenService } from '../tokens/token.service';
import type { IssuedToken } from '../tokens/token.service';
import { InvalidCredentialsError } from '../../service-runtime/errors/service-error';
import { RefreshCommand } from './refresh.command';

@CommandHandler(RefreshCommand)
export class RefreshHandler implements ICommandHandler<RefreshCommand, IssuedToken> {
  constructor(
    private readonly refreshTokens: RefreshTokenService,
    private readonly accounts: UserRepository,
    private readonly tokens: TokenService,
  ) {}

  async execute(command: RefreshCommand): Promise<IssuedToken> {
    const stored = await this.refreshTokens.findLive(command.refreshToken);

    if (stored === null) {
      throw new InvalidCredentialsError();
    }

    const identity = await this.accounts.findIdentityById(stored.ownerId);

    if (identity === null) {
      throw new InvalidCredentialsError();
    }

    return this.tokens.issue({ id: identity.id, email: identity.email });
  }
}
