import { Controller, Get, OnModuleInit } from '@nestjs/common';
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
  @Get()
  describe(): ServiceDescription {
    return buildServiceDescription();
  }
}
