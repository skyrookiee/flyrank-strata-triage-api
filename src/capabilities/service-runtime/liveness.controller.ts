import { Controller, Get, OnModuleInit } from '@nestjs/common';
import { ApiOperation } from '@nestjs/swagger';
import { ApiResponses } from './openapi/api-responses.decorator';
import { PUBLIC_ERROR_CODES, responses } from './openapi/error-schemas';
import { PublicRoute } from './errors/public-route.decorator';
import { RouteCatalog } from './route-catalog';

export interface LivenessAnswer {
  status: 'ok';
  uptimeSeconds: number;
  timestamp: string;
}

@Controller('health')
export class LivenessController implements OnModuleInit {
  constructor(private readonly catalog: RouteCatalog) {}

  onModuleInit(): void {
    this.catalog.register('GET', '/health');
  }

  @PublicRoute()
  @ApiOperation({ summary: 'Whether the process is alive.' })
  @ApiResponses(responses({ status: 200, description: 'The liveness of the process.' }, PUBLIC_ERROR_CODES))
  @Get()
  liveness(): LivenessAnswer {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
