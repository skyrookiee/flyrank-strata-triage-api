import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { UserRepository } from '../accounts/user.repository';
import { RefreshTokenService } from '../tokens/refresh-token.service';
import { TokenService } from '../tokens/token.service';
import type { IssuedSession } from '../session';
import { InvalidCredentialsError } from '../../service-runtime/errors/service-error';
import { RefreshCommand } from './refresh.command';

@CommandHandler(RefreshCommand)
export class RefreshHandler implements ICommandHandler<RefreshCommand, IssuedSession> {
  constructor(
    private readonly refreshTokens: RefreshTokenService,
    private readonly accounts: UserRepository,
    private readonly tokens: TokenService,
  ) {}

     
                                                                       
    
                                                                           
                                                                             
                                                                            
                                                                  
     
  async execute(command: RefreshCommand): Promise<IssuedSession> {
    const presented = await this.refreshTokens.find(command.refreshToken);

    if (presented === null) {
      throw new InvalidCredentialsError();
    }

    if (presented.revokedAt !== null) {
      await this.refreshTokens.revokeFamily(presented.familyId);
      throw new InvalidCredentialsError();
    }

    if (presented.expiresAt.getTime() <= Date.now()) {
      throw new InvalidCredentialsError();
    }

    const identity = await this.accounts.findIdentityById(presented.ownerId);

    if (identity === null) {
      throw new InvalidCredentialsError();
    }

    const rotated = await this.refreshTokens.rotate(presented);

    if (rotated === null) {
      await this.refreshTokens.revokeFamily(presented.familyId);
      throw new InvalidCredentialsError();
    }

    const access = this.tokens.issue({ id: identity.id, email: identity.email });

    return {
      ...access,
      refreshToken: rotated.token,
      refreshTokenExpiresIn: rotated.expiresIn,
    };
  }
}
