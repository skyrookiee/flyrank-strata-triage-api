import request from 'supertest';
import type { Server } from 'node:http';

export const ACCOUNT_PASSWORD = 'a-long-enough-password';

export interface TestAccount {
  readonly id: string;
  readonly email: string;
  readonly token: string;
  readonly authorization: string;
  readonly registrationStatus: number;
  readonly loginStatus: number;
  readonly registration: Record<string, unknown>;
  readonly login: Record<string, unknown>;
}

export async function createAccount(
  server: Server,
  email: string,
  password: string = ACCOUNT_PASSWORD,
): Promise<TestAccount> {
  const registered = await request(server).post('/api/v1/auth/register').send({ email, password });
  const account = registered.body as { id: string; email: string };

  const loggedIn = await request(server).post('/api/v1/auth/login').send({ email, password });
  const issued = loggedIn.body as { accessToken: string };

  return {
    id: account.id,
    email,
    token: issued.accessToken,
    authorization: `Bearer ${issued.accessToken}`,
    registrationStatus: registered.status,
    loginStatus: loggedIn.status,
    registration: registered.body as Record<string, unknown>,
    login: loggedIn.body as Record<string, unknown>,
  };
}
