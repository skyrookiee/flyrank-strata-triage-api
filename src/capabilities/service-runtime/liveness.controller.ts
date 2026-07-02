import { Controller, Get, OnModuleInit } from '@nestjs/common';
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
  @Get()
  liveness(): LivenessAnswer {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }
}
