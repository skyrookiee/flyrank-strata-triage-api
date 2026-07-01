import 'reflect-metadata';
import { Logger } from 'nestjs-pino';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { API_PREFIX } from './capabilities/service-runtime/service-identity';

const DEFAULT_PORT = 3000;

function readPort(): number {
  const raw = process.env['APP_PORT'];
  if (raw === undefined || raw === '') {
    return DEFAULT_PORT;
  }
  return Number(raw);
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
  await app.listen(readPort());
}

void bootstrap();
