import type { IssuedToken } from './tokens/token.service';

export interface IssuedSession extends IssuedToken {
  readonly refreshToken: string;
  readonly refreshTokenExpiresIn: number;
}
