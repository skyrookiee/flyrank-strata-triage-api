import { Body, Controller, HttpCode, OnModuleInit, Post } from '@nestjs/common';
import { ApiBody, ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { PUBLIC_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { LogoutCommand } from './logout/logout.command';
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
}
