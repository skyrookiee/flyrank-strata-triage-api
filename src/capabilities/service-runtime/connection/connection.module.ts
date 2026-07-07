import { Inject, Injectable, Logger, Module } from '@nestjs/common';
import type { OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CONFIGURATION, ConfigurationModule } from '../configuration/configuration.module';
import type { ServiceConfiguration } from '../configuration/configuration';
import { buildDataSourceOptions } from './data-source';
import { managedEntities } from './managed-entities';

@Injectable()
export class DatabaseConnection implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DatabaseConnection.name);

  constructor(@Inject(DataSource) private readonly dataSource: DataSource) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.dataSource.initialize();
    } catch (error) {
      this.logger.error(`the database could not be reached: ${describe(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.dataSource.isInitialized) {
      await this.dataSource.destroy();
      this.logger.log('the database pool is closed');
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

@Module({
  imports: [ConfigurationModule],
  providers: [
    {
      provide: DataSource,
      useFactory: (configuration: ServiceConfiguration) =>
        new DataSource(buildDataSourceOptions(configuration.database, { entities: managedEntities() })),
      inject: [CONFIGURATION],
    },
    DatabaseConnection,
  ],
  exports: [DataSource],
})
export class ConnectionModule {}
