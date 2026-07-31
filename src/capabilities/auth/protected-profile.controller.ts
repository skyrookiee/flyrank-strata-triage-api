import { Controller, Get, OnModuleInit } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { QueryBus } from '@nestjs/cqrs';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { PROTECTED_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { toAccountResponse } from './accounts/account-response';
import type { AccountResponse } from './accounts/account-response';
import { CurrentAccountQuery } from './authentication/current-account.query';
import { accountSchema } from './openapi/auth-schemas';

   
                                         
  
                                                                             
                                                                             
                                                                              
                                                         
   
@ApiTags('authentication')
@ApiBearerAuth()
@Controller('protected')
export class ProtectedProfileController implements OnModuleInit {
  constructor(
    private readonly queryBus: QueryBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/protected/profile');
  }

  @ApiOperation({ summary: 'The profile of the account the bearer token names.' })
  @ApiResponses(
    responses({ status: 200, description: 'The profile of the caller.', schema: accountSchema }, PROTECTED_ERROR_CODES),
  )
  @Get('profile')
  async profile(@CurrentCaller() caller: CallerIdentity): Promise<AccountResponse> {
    const account = await this.queryBus.execute(new CurrentAccountQuery(caller.id));

    return toAccountResponse(account);
  }
}
