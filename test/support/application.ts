import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { AppModule } from '../../src/app.module';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';

export async function createApplication(): Promise<INestApplication> {
  const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = testingModule.createNestApplication({ bodyParser: false });

  app.setGlobalPrefix(API_PREFIX);
  await app.init();
  app.useLogger(app.get(Logger));

  return app;
}
