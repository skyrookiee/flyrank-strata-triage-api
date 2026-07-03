import type { AccountIdentity } from './account-identity';

export interface AccountResponse {
  readonly id: string;
  readonly email: string;
  readonly createdAt: string;
}

export function toAccountResponse(account: AccountIdentity): AccountResponse {
  return {
    id: account.id,
    email: account.email,
    createdAt: account.createdAt.toISOString(),
  };
}
