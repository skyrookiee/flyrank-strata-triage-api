import type { AccountIdentity } from '../accounts/account-identity';

export const CALLER_IDENTITY = 'strata:caller';

export type CallerIdentity = AccountIdentity;

declare module 'express-serve-static-core' {
  interface Request {
    [CALLER_IDENTITY]?: CallerIdentity;
  }
}
