import { Controller, Get, OnModuleInit } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { toAccountResponse } from './accounts/account-response';
import type { AccountResponse } from './accounts/account-response';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import { CurrentAccountQuery } from './authentication/current-account.query';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';

@Controller('auth')
export class CurrentAccountController implements OnModuleInit {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/auth/me');
  }

  @Get('me')
  async currentAccount(@CurrentCaller() caller: CallerIdentity): Promise<AccountResponse> {
    const account = await this.queryBus.execute(new CurrentAccountQuery(caller.id));

    return toAccountResponse(account);
  }
}
