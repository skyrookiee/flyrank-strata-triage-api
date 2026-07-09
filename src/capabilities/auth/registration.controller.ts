import { Body, Controller, HttpCode, OnModuleInit, Post } from '@nestjs/common';
import { ApiBody, ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { toAccountResponse } from './accounts/account-response';
import type { AccountResponse } from './accounts/account-response';
import { RegisterAccountCommand } from './accounts/registration.command';
import { registrationRequest } from './accounts/registration-request';
import { PUBLIC_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { accountSchema, registrationRequestSchema } from './openapi/auth-schemas';
import type { RegistrationRequest } from './accounts/registration-request';

   
                                        
  
                                                                      
                                                                          
                                                                           
                                             
   
@Controller('auth')
export class RegistrationController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/auth/register');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'Create an account.' })
  @ApiBody({ schema: registrationRequestSchema })
  @ApiResponses(
    responses({ status: 201, description: 'The account that was created.', schema: accountSchema }, PUBLIC_ERROR_CODES),
  )
  @Post('register')
  @HttpCode(201)
  async register(@Body(bodyValidation(registrationRequest)) body: RegistrationRequest): Promise<AccountResponse> {
    const account = await this.commandBus.execute(new RegisterAccountCommand(body.email, body.password));

    return toAccountResponse(account);
  }
}
