import { Query } from '@nestjs/cqrs';
import type { AccountIdentity } from '../accounts/account-identity';

export class CurrentAccountQuery extends Query<AccountIdentity> {
  constructor(public readonly accountId: string) {
    super();
  }
}
