import { Command } from '@nestjs/cqrs';
import type { IssuedToken } from '../tokens/token.service';

export class RefreshCommand extends Command<IssuedToken> {
  constructor(public readonly refreshToken: string) {
    super();
  }
}
