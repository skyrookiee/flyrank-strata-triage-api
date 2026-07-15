import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { UserRepository } from '../accounts/user.repository';
import { identityOf } from '../accounts/account-identity';
import type { AccountIdentity } from '../accounts/account-identity';
import { UnauthorizedError } from '../../service-runtime/errors/service-error';
import { CurrentAccountQuery } from './current-account.query';

@QueryHandler(CurrentAccountQuery)
export class CurrentAccountHandler implements IQueryHandler<CurrentAccountQuery, AccountIdentity> {
  constructor(private readonly accounts: UserRepository) {}

  async execute(query: CurrentAccountQuery): Promise<AccountIdentity> {
    const account = await this.accounts.findById(query.accountId);

    if (account === null) {
      throw new UnauthorizedError();
    }

    return identityOf(account);
  }
}
