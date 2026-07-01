import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigurationModule } from './configuration/configuration.module';
import { GlobalExceptionFilter } from './errors/global-exception.filter';
import { RootDescriptionController } from './root-description.controller';
import { RouteCatalog } from './route-catalog';

@Module({
  imports: [ConfigurationModule],
  controllers: [RootDescriptionController],
  providers: [RouteCatalog, { provide: APP_FILTER, useClass: GlobalExceptionFilter }],
  exports: [ConfigurationModule, RouteCatalog],
})
export class ServiceRuntimeModule {}
