import type { RegisteredAccount } from './registered-account';

export interface AccountResponse {
  readonly id: string;
  readonly email: string;
  readonly createdAt: string;
}

export function toAccountResponse(account: RegisteredAccount): AccountResponse {
  return {
    id: account.id,
    email: account.email,
    createdAt: account.createdAt.toISOString(),
  };
}
