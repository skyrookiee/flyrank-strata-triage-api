import { Controller, Get, Header, OnModuleInit } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from '../openapi/api-responses.decorator';
import { PUBLIC_ERROR_CODES, responses } from '../openapi/error-schemas';
import { PublicRoute } from '../errors/public-route.decorator';
import { RouteCatalog } from '../route-catalog';
import { MetricsService } from './metrics.service';

@Controller('metrics')
export class MetricsController implements OnModuleInit {
  constructor(
    private readonly metrics: MetricsService,
    private readonly catalog: RouteCatalog,
  ) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/metrics');
  }

  @PublicRoute((configuration) => configuration.observability?.metricsPublic ?? true)
  @ApiOperation({ summary: 'The measurements of the service.' })
  @ApiResponses(responses({ status: 200, description: 'The measurements, written for a scraper.' }, PUBLIC_ERROR_CODES))
  @Get()
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  measurements(): string {
    return this.metrics.render();
  }
}
