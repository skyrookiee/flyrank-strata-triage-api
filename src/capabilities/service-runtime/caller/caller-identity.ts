export const CALLER_IDENTITY = 'strata:caller';

export interface CallerIdentity {
  readonly id: string;
  readonly email: string;
  readonly createdAt: Date;
}

declare module 'express-serve-static-core' {
  interface Request {
    [CALLER_IDENTITY]?: CallerIdentity;
  }
}
