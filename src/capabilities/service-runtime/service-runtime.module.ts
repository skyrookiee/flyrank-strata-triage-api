import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ConfigurationModule } from './configuration/configuration.module';
import { GlobalExceptionFilter } from './errors/global-exception.filter';
import { RouteCatalog } from './route-catalog';
import { MetricsController } from './metrics/metrics.controller';
import { MetricsService } from './metrics/metrics.service';

@Module({
  imports: [ConfigurationModule],
  controllers: [MetricsController],
  providers: [RouteCatalog, MetricsService, { provide: APP_FILTER, useClass: GlobalExceptionFilter }],
  exports: [ConfigurationModule, RouteCatalog, MetricsService],
})
export class ServiceRuntimeModule {}
