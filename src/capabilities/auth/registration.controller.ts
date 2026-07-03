import { Body, Controller, HttpCode, OnModuleInit, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { toAccountResponse } from './accounts/account-response';
import type { AccountResponse } from './accounts/account-response';
import { RegisterAccountCommand } from './accounts/registration.command';
import { registrationRequest } from './accounts/registration-request';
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
  @Post('register')
  @HttpCode(201)
  async register(@Body(bodyValidation(registrationRequest)) body: RegistrationRequest): Promise<AccountResponse> {
    const account = await this.commandBus.execute(new RegisterAccountCommand(body.email, body.password));

    return toAccountResponse(account);
  }
}
