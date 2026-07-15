export interface AccountIdentity {
  readonly id: string;
  readonly email: string;
  readonly createdAt: Date;
}

export type AccountMembers = Pick<AccountIdentity, 'id' | 'email' | 'createdAt'>;

export function identityOf(account: AccountMembers): AccountIdentity {
  return { id: account.id, email: account.email, createdAt: account.createdAt };
}
