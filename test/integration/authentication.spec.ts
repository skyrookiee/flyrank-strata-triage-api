import type { INestApplication } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { createApplication } from '../support/application';

const PASSWORD = 'a-long-enough-password';

describe('the authentication guard against the database', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let dataSource: DataSource;
  let tokens: TokenService;

  beforeAll(async () => {
    app = await createApplication();
    commandBus = app.get(CommandBus);
    dataSource = app.get(DataSource);
    tokens = app.get(TokenService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('resolves the identity from the stored row rather than from the token claims', async () => {
    const account = await commandBus.execute<{ id: string; email: string }>(
      new RegisterAccountCommand('ada@example.com', PASSWORD),
    );

    const token = tokens.issue({ id: account.id, email: 'someone-else@example.com' });

    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token.accessToken}`);

    expect(response.status).toBe(200);
    expect(response.body.email).toBe('ada@example.com');
    expect(response.body.id).toBe(account.id);
  });

  it('answers with exactly the identifier, the address and the creation timestamp', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('grace@example.com', PASSWORD));
    const token = tokens.issue({ id: account.id, email: 'grace@example.com' });

    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token.accessToken}`);

    expect(Object.keys(response.body).sort()).toEqual(['createdAt', 'email', 'id']);
    expect(response.body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('carries no credential material', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('linus@example.com', PASSWORD));
    const token = tokens.issue({ id: account.id, email: 'linus@example.com' });

    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token.accessToken}`);

    expect(JSON.stringify(response.body)).not.toContain('scrypt');
    expect(JSON.stringify(response.body)).not.toContain('password');
  });

  it('resolves the identity again on every request, so a change is visible at once', async () => {
    const account = await commandBus.execute<{ id: string }>(
      new RegisterAccountCommand('margaret@example.com', PASSWORD),
    );
    const token = tokens.issue({ id: account.id, email: 'margaret@example.com' });

    await dataSource.query('UPDATE users SET email = $1 WHERE id = $2', ['renamed@example.com', account.id]);

    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token.accessToken}`);

    expect(response.body.email).toBe('renamed@example.com');
  });

  it('refuses a token whose account was deleted, even though the token has not expired', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('ken@example.com', PASSWORD));
    const token = tokens.issue({ id: account.id, email: 'ken@example.com' });

    await dataSource.query('DELETE FROM users WHERE id = $1', [account.id]);

    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('authorization', `Bearer ${token.accessToken}`);

    expect(response.status).toBe(401);
    expect(response.body.code).toBe('unauthorized');
  });
});
