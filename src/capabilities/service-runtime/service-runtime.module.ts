import { Module } from '@nestjs/common';
import { ConfigurationModule } from './configuration/configuration.module';
import { RootDescriptionController } from './root-description.controller';
import { RouteCatalog } from './route-catalog';

@Module({
  imports: [ConfigurationModule],
  controllers: [RootDescriptionController],
  providers: [RouteCatalog],
  exports: [ConfigurationModule, RouteCatalog],
})
export class ServiceRuntimeModule {}
