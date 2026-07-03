import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { createApplication } from '../support/application';

const STORED_FORMAT = /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;
const PASSWORD = 'a-long-enough-password';

describe('the registration endpoint', () => {
  let app: INestApplication;
  let accounts: UserRepository;

  beforeAll(async () => {
    app = await createApplication();
    accounts = app.get(UserRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers 201 with the identifier, the address and the moment of creation', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'ada@example.com', password: PASSWORD });

    expect(response.status).toBe(201);
    expect(Object.keys(response.body).sort()).toEqual(['createdAt', 'email', 'id']);
    expect(response.body.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(response.body.email).toBe('ada@example.com');
    expect(response.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('stores the address in its canonical form and answers with it', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: '  ADA@Canonical.COM  ', password: PASSWORD });

    expect(response.status).toBe(201);
    expect(response.body.email).toBe('ada@canonical.com');

    const stored = await accounts.findByEmailAddress('ada@canonical.com');
    expect(stored?.email).toBe('ada@canonical.com');
  });

  it('stores a hash rather than the password and answers with no password material', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'grace@example.com', password: PASSWORD });

    expect(JSON.stringify(response.body)).not.toContain(PASSWORD);

    const stored = await accounts.findByEmailAddress('grace@example.com');
    expect(stored?.passwordHash).toMatch(STORED_FORMAT);
    expect(stored?.passwordHash).not.toContain(PASSWORD);
  });

  it('refuses a second account for the same address with 409', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'linus@example.com', password: PASSWORD });
    const second = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'linus@example.com', password: PASSWORD });

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('email_already_registered');
    expect(second.body.message).toBe('An account already exists for that email address.');
  });

  it('refuses an address that is not an address with 400 and a detail naming the field', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-address', password: PASSWORD });

    expect(response.status).toBe(400);
    expect(response.body.code).toBe('validation_failed');
    expect(response.body.details.map((detail: { field: string }) => detail.field)).toContain('email');
  });

  it('refuses a short password with 400 and a detail naming the field', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'margaret@example.com', password: 'short' });

    expect(response.status).toBe(400);
    expect(response.body.details.map((detail: { field: string }) => detail.field)).toContain('password');
  });

  it('refuses a body that carries a property the request does not define', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'ken@example.com', password: PASSWORD, role: 'admin' });

    expect(response.status).toBe(400);
    expect(response.body.details.map((detail: { field: string }) => detail.field)).toContain('role');
  });

  it('answers a path that exists under another method with 405', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/auth/register');

    expect(response.status).toBe(405);
    expect(response.body.code).toBe('method_not_allowed');
  });
});
