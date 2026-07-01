import { Controller, Get, OnModuleInit } from '@nestjs/common';
import { API_PREFIX, DOCUMENTATION_LOCATION, SERVICE_NAME, SERVICE_VERSION } from './service-identity';
import { RouteCatalog } from './route-catalog';

export interface ServiceDescription {
  name: string;
  version: string;
  documentation: string;
  routeGroups: Record<string, string[]>;
}

@Controller()
export class RootDescriptionController implements OnModuleInit {
  constructor(private readonly catalog: RouteCatalog) {}

  onModuleInit(): void {
    this.catalog.register('public', 'GET', `/${API_PREFIX}`);
  }

  @Get()
  describe(): ServiceDescription {
    return {
      name: SERVICE_NAME,
      version: SERVICE_VERSION,
      documentation: DOCUMENTATION_LOCATION,
      routeGroups: this.catalog.describe(),
    };
  }
}
