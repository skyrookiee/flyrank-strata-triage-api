import type { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { createApplication } from './application';
import { truncateTestDatabase } from './database';

export interface IdentityApplication {
  readonly app: INestApplication;
  readonly server: Server;
}

export function registerIdentityApplication(): () => IdentityApplication {
  let started: IdentityApplication | undefined;

  beforeAll(async () => {
    await truncateTestDatabase();
    const app = await createApplication();
    started = { app, server: app.getHttpServer() };
  });

  afterAll(async () => {
    await started?.app.close();
  });

  return () => {
    if (started === undefined) {
      throw new Error('the identity application was not started');
    }
    return started;
  };
}
