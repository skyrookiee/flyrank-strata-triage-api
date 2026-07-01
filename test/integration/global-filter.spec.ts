import request from 'supertest';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { AppModule } from '../../src/app.module';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';
import { readExampleEnvironment } from './example-environment';

describe('the filter as an application-wide filter', () => {
  let app: INestApplication;

  beforeAll(async () => {
    for (const [name, value] of Object.entries(readExampleEnvironment())) {
      process.env[name] = value;
    }

    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix(API_PREFIX);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers a path no controller declares with the envelope rather than a framework body', async () => {
    const response = await request(app.getHttpServer()).get(`/${API_PREFIX}/does-not-exist`);

    expect(response.status).toBe(404);
    expect(response.body.code).toBe('route_not_found');
    expect(Object.keys(response.body)).toEqual([
      'statusCode',
      'code',
      'message',
      'details',
      'path',
      'timestamp',
      'requestId',
    ]);
  });

  it('answers a request that matches a path but not its method with method_not_allowed', async () => {
    const response = await request(app.getHttpServer()).post(`/${API_PREFIX}`);

    expect(response.status).toBe(405);
    expect(response.body.code).toBe('method_not_allowed');
  });

  it('answers a malformed body with validation_failed and a detail naming the body', async () => {
    const response = await request(app.getHttpServer())
      .post(`/${API_PREFIX}`)
      .set('Content-Type', 'application/json')
      .send('{not json');

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('validation_failed');
    expect(response.body.details[0].field).toBe('body');
  });
});
