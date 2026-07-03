import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';

export const TOKEN_TYPE = 'Bearer';

export const SIGNING_ALGORITHM = 'HS256';

export interface IssuedToken {
  readonly accessToken: string;
  readonly tokenType: typeof TOKEN_TYPE;
  readonly expiresIn: number;
}

export interface TokenClaims {
  readonly sub: string;
  readonly email: string;
  readonly iat: number;
  readonly exp: number;
}

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  issue(account: { readonly id: string; readonly email: string }): IssuedToken {
    const expiresIn = this.configuration.authentication.jwtExpiresInSeconds;
    const accessToken = this.jwt.sign(
      { sub: account.id, email: account.email },
      { algorithm: SIGNING_ALGORITHM, expiresIn },
    );

    return { accessToken, tokenType: TOKEN_TYPE, expiresIn };
  }

     
                                                     
    
                                                                      
                                                                           
                                                                    
                                                                           
                                                               
     
  verify(token: string): TokenClaims | null {
    try {
      return this.jwt.verify<TokenClaims>(token, { algorithms: [SIGNING_ALGORITHM] });
    } catch {
      return null;
    }
  }
}
