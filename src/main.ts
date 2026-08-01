import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { Server } from 'node:http';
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
import { LivenessController } from './capabilities/service-runtime/liveness.controller';
import { ReadinessController } from './capabilities/service-runtime/readiness.controller';
import { RootDescriptionController } from './capabilities/service-runtime/root-description.controller';
import { OPS_PAGE } from './capabilities/service-runtime/ops/ops-page';
import { installFlowPage } from './capabilities/service-runtime/flow/static-flow';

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
  installFlowPage(app);
  installOperationalAliases(app);

  await app.init();
  await app.listen(configuration.process.port);
  configureServerTimeouts(app);

  registerGracefulShutdown(app, configuration);
}

   
                                                                         
  
                                                                              
                                                                              
                                                                            
                                                                     
   
function installOperationalAliases(app: INestApplication): void {
  app.use((request: Request, response: Response, next: NextFunction) => {
    if (request.method !== 'GET') {
      next();
      return;
    }

    if (request.path === '/') {
      response.json(app.get(RootDescriptionController).describe());
      return;
    }

    if (request.path === '/health') {
      response.json(app.get(LivenessController).liveness());
      return;
    }

    if (request.path === '/health/ready') {
      void app
        .get(ReadinessController)
        .answer()
        .then((answer) => {
          response.status(answer.database === 'up' ? 200 : 503).json(answer);
        })
        .catch(() => {
          response.status(503).json({ status: 'degraded', database: 'down', timestamp: new Date().toISOString() });
        });
      return;
    }

    if (request.path === '/ops') {
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.send(OPS_PAGE);
      return;
    }

    next();
  });
}

   
                                                  
  
                                                                            
                                                                          
                                                                  
   
function configureServerTimeouts(app: INestApplication): void {
  const server = app.getHttpServer() as Server;

  server.requestTimeout = 30_000;
  server.headersTimeout = 25_000;
  server.keepAliveTimeout = 5_000;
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
