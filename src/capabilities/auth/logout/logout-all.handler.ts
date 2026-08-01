import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { RefreshTokenService } from '../tokens/refresh-token.service';
import { LogoutAllCommand } from './logout-all.command';

@CommandHandler(LogoutAllCommand)
export class LogoutAllHandler implements ICommandHandler<LogoutAllCommand, void> {
  constructor(private readonly refreshTokens: RefreshTokenService) {}

  async execute(command: LogoutAllCommand): Promise<void> {
    await this.refreshTokens.revokeAll(command.ownerId);
  }
}
