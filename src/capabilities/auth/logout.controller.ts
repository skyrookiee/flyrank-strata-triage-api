import { Body, Controller, HttpCode, OnModuleInit, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CurrentCaller } from '../service-runtime/caller/current-caller.decorator';
import type { CallerIdentity } from '../service-runtime/caller/caller-identity';
import { PROTECTED_ERROR_CODES, PUBLIC_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { LogoutCommand } from './logout/logout.command';
import { LogoutAllCommand } from './logout/logout-all.command';
import { refreshRequest } from './refresh/refresh-request';
import { refreshRequestSchema } from './openapi/auth-schemas';
import type { RefreshRequest } from './refresh/refresh-request';

@Controller('auth')
export class LogoutController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/auth/logout');
    this.catalog.register('POST', '/auth/logout-all');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'End a session.' })
  @ApiBody({ schema: refreshRequestSchema })
  @ApiResponses(responses({ status: 204, description: 'The session is ended.' }, PUBLIC_ERROR_CODES))
  @Post('logout')
  @HttpCode(204)
  async logout(@Body(bodyValidation(refreshRequest)) body: RefreshRequest): Promise<void> {
    await this.commandBus.execute(new LogoutCommand(body.refreshToken));
  }

  @ApiBearerAuth()
  @ApiOperation({ summary: 'End every session of the calling account.' })
  @ApiResponses(
    responses({ status: 204, description: 'Every refresh token of the account is revoked.' }, PROTECTED_ERROR_CODES),
  )
  @Post('logout-all')
  @HttpCode(204)
  async logoutAll(@CurrentCaller() caller: CallerIdentity): Promise<void> {
    await this.commandBus.execute(new LogoutAllCommand(caller.id));
  }
}
