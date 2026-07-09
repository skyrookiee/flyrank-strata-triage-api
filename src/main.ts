import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from './app.module';
import { API_PREFIX } from './capabilities/service-runtime/service-identity';
import {
  ConfigurationError,
  formatConfigurationFailures,
  loadConfiguration,
} from './capabilities/service-runtime/configuration/configuration';
import type { ServiceConfiguration } from './capabilities/service-runtime/configuration/configuration';
import { PromptAssetError, loadPromptAsset } from './capabilities/ai-triage/prompt/prompt-asset';
import { serveOpenApiDocument } from './capabilities/service-runtime/openapi/openapi-setup';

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

function assertPromptAssetIsUsable(): void {
  try {
    loadPromptAsset();
  } catch (error) {
    if (error instanceof PromptAssetError) {
      process.stderr.write(`strata: the prompt asset is invalid\n${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}

export async function bootstrap(): Promise<void> {
  const configuration = readConfiguration();
  assertPromptAssetIsUsable();

  const app = await NestFactory.create(AppModule, { bufferLogs: true, bodyParser: false });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);

  serveOpenApiDocument(app);

  await app.init();
  await app.listen(configuration.process.port);

  registerGracefulShutdown(app, configuration);
}

   
                               
  
                                                                            
                                                                              
                                                                           
                                                                              
                                                                         
                
   
function registerGracefulShutdown(app: INestApplication, configuration: ServiceConfiguration): void {
  app.enableShutdownHooks(['SIGTERM', 'SIGINT'], { useProcessExit: true });

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      setTimeout(() => {
        process.stderr.write('strata: the shutdown grace period expired before the work in flight finished\n');
        process.exit(1);
      }, configuration.process.shutdownGraceSeconds * 1000);
    });
  }
}

if (require.main === module) {
  void bootstrap();
}
