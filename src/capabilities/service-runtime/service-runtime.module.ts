import { Module } from '@nestjs/common';
import { RootDescriptionController } from './root-description.controller';
import { RouteCatalog } from './route-catalog';

@Module({
  controllers: [RootDescriptionController],
  providers: [RouteCatalog],
  exports: [RouteCatalog],
})
export class ServiceRuntimeModule {}
