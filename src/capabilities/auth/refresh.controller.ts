import { Body, Controller, HttpCode, OnModuleInit, Post } from '@nestjs/common';
import { ApiBody, ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from '../service-runtime/openapi/api-responses.decorator';
import { CommandBus } from '@nestjs/cqrs';
import { PublicRoute } from '../service-runtime/errors/public-route.decorator';
import { bodyValidation } from '../service-runtime/errors/validation.pipe';
import { RouteCatalog } from '../service-runtime/route-catalog';
import { CREDENTIAL_ERROR_CODES, responses } from '../service-runtime/openapi/error-schemas';
import { RefreshCommand } from './refresh/refresh.command';
import { refreshRequest } from './refresh/refresh-request';
import { refreshRequestSchema, tokenSchema } from './openapi/auth-schemas';
import type { RefreshRequest } from './refresh/refresh-request';
import type { IssuedToken } from './tokens/token.service';

@Controller('auth')
export class RefreshController implements OnModuleInit {
  constructor(
    private readonly commandBus: CommandBus,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('POST', '/auth/refresh');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'Exchange a refresh token for a fresh access token.' })
  @ApiBody({ schema: refreshRequestSchema })
  @ApiResponses(
    responses({ status: 200, description: 'The fresh access token.', schema: tokenSchema }, CREDENTIAL_ERROR_CODES),
  )
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Body(bodyValidation(refreshRequest)) body: RefreshRequest): Promise<IssuedToken> {
    return this.commandBus.execute(new RefreshCommand(body.refreshToken));
  }
}
