import type { Account } from './account.entity';

export interface AccountIdentity {
  readonly id: string;
  readonly email: string;
  readonly createdAt: Date;
}

export function identityOf(account: Account): AccountIdentity {
  return { id: account.id, email: account.email, createdAt: account.createdAt };
}
