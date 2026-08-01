import { randomUUID } from 'node:crypto';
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

    await this.store.insert(ownerId, hashRefreshToken(token), this.expiry(), randomUUID());

    return { token, expiresIn };
  }

                                                                                  
  async find(token: string): Promise<RefreshTokenRow | null> {
    return this.store.findByHash(hashRefreshToken(token));
  }

  async findLive(token: string): Promise<RefreshTokenRow | null> {
    return this.store.findLiveByHash(hashRefreshToken(token), new Date());
  }

     
                                                                            
    
                                                                            
                                                                               
                       
     
  async rotate(presented: RefreshTokenRow): Promise<IssuedRefreshToken | null> {
    const token = newRefreshToken();
    const rotated = await this.store.rotate(presented, hashRefreshToken(token), this.expiry(), new Date());

    return rotated === null
      ? null
      : { token, expiresIn: this.configuration.authentication.refreshTokenExpiresInSeconds };
  }

  async revokeFamily(familyId: string): Promise<void> {
    await this.store.revokeFamily(familyId, new Date());
  }

  async revokeAll(ownerId: string): Promise<void> {
    await this.store.revokeAllForOwner(ownerId, new Date());
  }

  async withdraw(token: string): Promise<void> {
    await this.store.withdrawByHash(hashRefreshToken(token), new Date());
  }

  private expiry(): Date {
    return new Date(Date.now() + this.configuration.authentication.refreshTokenExpiresInSeconds * 1000);
  }
}
