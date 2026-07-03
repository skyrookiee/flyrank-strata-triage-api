import { Body, Controller, HttpCode, OnModuleInit, Post } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { LoginCommand } from './login/login.command';
import { loginRequest } from './login/login-request';
import type { LoginRequest } from './login/login-request';
import type { IssuedToken } from './tokens/token.service';

@Controller('auth')
export class LoginController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/auth/login');
  }

  @PublicRoute()
  @Post('login')
  @HttpCode(200)
  async login(@Body(bodyValidation(loginRequest)) body: LoginRequest): Promise<IssuedToken> {
    return this.commandBus.execute(new LoginCommand(body.email, body.password));
  }
}
