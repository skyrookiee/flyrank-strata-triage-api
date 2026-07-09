import { Controller, Get, OnModuleInit } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from './openapi/api-responses.decorator';
import { PUBLIC_ERROR_CODES, responses } from './openapi/error-schemas';
import { serviceDescriptionSchema } from './openapi/service-description-schema';
import { PublicRoute } from './errors/public-route.decorator';
import { RouteCatalog } from './route-catalog';
import { buildServiceDescription } from './service-description';
import type { ServiceDescription } from './service-description';

@Controller()
export class RootDescriptionController implements OnModuleInit {
  constructor(private readonly catalog: RouteCatalog) {}

  onModuleInit(): void {
    this.catalog.register('GET', '');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'The routes the service offers, grouped by capability.' })
  @ApiResponses(
    responses(
      { status: 200, description: 'The description of the service.', schema: serviceDescriptionSchema },
      PUBLIC_ERROR_CODES,
    ),
  )
  @Get()
  describe(): ServiceDescription {
    return buildServiceDescription();
  }
}
