import { Inject, Injectable } from '@nestjs/common';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { hashRefreshToken, newRefreshToken } from './refresh-token';
import { RefreshTokenRepository } from './refresh-token.repository';
import type { RefreshTokenRow } from './refresh-token.repository';

export type { RefreshTokenRow } from './refresh-token.repository';

export interface IssuedRefreshToken {
  readonly token: string;
  readonly expiresIn: number;
}

@Injectable()
export class RefreshTokenService {
  constructor(
    private readonly store: RefreshTokenRepository,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  async issue(ownerId: string): Promise<IssuedRefreshToken> {
    const expiresIn = this.configuration.authentication.refreshTokenExpiresInSeconds;
    const token = newRefreshToken();

    await this.store.insert(ownerId, hashRefreshToken(token), new Date(Date.now() + expiresIn * 1000));

    return { token, expiresIn };
  }

  async findLive(token: string): Promise<RefreshTokenRow | null> {
    return this.store.findLiveByHash(hashRefreshToken(token), new Date());
  }

  async withdraw(token: string): Promise<void> {
    await this.store.withdrawByHash(hashRefreshToken(token), new Date());
  }
}
