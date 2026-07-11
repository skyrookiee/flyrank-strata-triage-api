import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';
import { RefreshTokenService } from '../tokens/refresh-token.service';
import { LogoutCommand } from './logout.command';

@CommandHandler(LogoutCommand)
export class LogoutHandler implements ICommandHandler<LogoutCommand, void> {
  constructor(private readonly refreshTokens: RefreshTokenService) {}

  async execute(command: LogoutCommand): Promise<void> {
    await this.refreshTokens.withdraw(command.refreshToken);
  }
}
