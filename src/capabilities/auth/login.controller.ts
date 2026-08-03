import { Body, Controller, HttpCode, OnModuleInit, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBody, ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { clientIp } from '../service-runtime/transport/client-ip';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { LoginCommand } from './login/login.command';
import { loginRequest } from './login/login-request';
import { CREDENTIAL_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { loginRequestSchema, sessionSchema } from './openapi/auth-schemas';
import type { LoginRequest } from './login/login-request';
import type { IssuedSession } from './session';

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
  @ApiOperation({ summary: 'Exchange a credential for a session.' })
  @ApiBody({ schema: loginRequestSchema })
  @ApiResponses(
    responses(
      { status: 200, description: 'The session that was issued.', schema: sessionSchema },
      CREDENTIAL_ERROR_CODES,
    ),
  )
  @Post('login')
  @HttpCode(200)
  async login(@Body(bodyValidation(loginRequest)) body: LoginRequest, @Req() request: Request): Promise<IssuedSession> {
    return this.commandBus.execute(new LoginCommand(body.email, body.password, clientIp(request)));
  }
}
