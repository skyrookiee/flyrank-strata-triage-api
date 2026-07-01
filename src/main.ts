import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { API_PREFIX } from './capabilities/service-runtime/service-identity';
import {
  ConfigurationError,
  formatConfigurationFailures,
  loadConfiguration,
} from './capabilities/service-runtime/configuration/configuration';
import type { ServiceConfiguration } from './capabilities/service-runtime/configuration/configuration';

function readConfiguration(): ServiceConfiguration {
  try {
    return loadConfiguration();
  } catch (error) {
    if (error instanceof ConfigurationError) {
      process.stderr.write(`strata: the configuration is invalid\n${formatConfigurationFailures(error.failures)}\n`);
      process.exit(1);
    }
    throw error;
  }
}

async function bootstrap(): Promise<void> {
  const configuration = readConfiguration();

  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  await app.listen(configuration.process.port);
}

void bootstrap();
