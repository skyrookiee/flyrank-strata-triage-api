import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { normaliseEmailAddress } from '../accounts/email-address';
import { UserRepository } from '../accounts/user.repository';
import { AttemptLimiter } from '../limits/attempt-limiter';
import { PasswordService } from '../password/password.service';
import { RefreshTokenService } from '../tokens/refresh-token.service';
import { TokenService } from '../tokens/token.service';
import type { IssuedSession } from '../session';
import { InvalidCredentialsError, RateLimitedError } from '../../service-runtime/errors/service-error';
import { retryAfterSeconds } from '../../service-runtime/limits/retry-after';
import { LoginCommand } from './login.command';

   
                                            
  
                                                                           
                                                                             
                                                                             
          
  
                                                                         
                                                                            
                                                                          
              
  
                                                                              
                                                                          
                                                  
   
@CommandHandler(LoginCommand)
export class LoginHandler implements ICommandHandler<LoginCommand, IssuedSession> {
  constructor(
    private readonly accounts: UserRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly refreshTokens: RefreshTokenService,
    private readonly limiter: AttemptLimiter,
  ) {}

  async execute(command: LoginCommand): Promise<IssuedSession> {
    const address = normaliseEmailAddress(command.email);
    const now = Date.now();
    const limit = this.limiter.check(address, now, command.ip);

    if (!limit.allowed) {
      throw new RateLimitedError(retryAfterSeconds(limit.retryAfterMs));
    }

    const account = await this.accounts.findByEmailAddress(address);

    if (account === null) {
      await this.passwords.dummyVerify(command.password);
      this.limiter.recordFailure(address, now, command.ip);
      throw new InvalidCredentialsError();
    }

    if (!(await this.passwords.verify(command.password, account.passwordHash))) {
      this.limiter.recordFailure(address, now, command.ip);
      throw new InvalidCredentialsError();
    }

    this.limiter.clear(address);

    const access = this.tokens.issue({ id: account.id, email: account.email });
    const refresh = await this.refreshTokens.issue(account.id);

    return {
      ...access,
      refreshToken: refresh.token,
      refreshTokenExpiresIn: refresh.expiresIn,
    };
  }
}
