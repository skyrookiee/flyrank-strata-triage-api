import request from 'supertest';
import { DataSource } from 'typeorm';
import { hashRefreshToken, newRefreshToken } from '../../src/capabilities/auth/tokens/refresh-token';
import { ACCOUNT_PASSWORD } from '../support/account';
import { registerIdentityApplication } from '../support/identity-application';

const LOGIN = '/api/v1/auth/login';
const REFRESH = '/api/v1/auth/refresh';
const LOGOUT = '/api/v1/auth/logout';
const LOGOUT_ALL = '/api/v1/auth/logout-all';
const ME = '/api/v1/auth/me';

interface SessionBody {
  readonly accessToken: string;
  readonly tokenType: string;
  readonly expiresIn: number;
  readonly refreshToken: string;
  readonly refreshTokenExpiresIn: number;
}

interface ErrorBody {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly details: { field: string; message: string }[] | null;
}

describe('the session over HTTP', () => {
  const application = registerIdentityApplication();

  async function logIn(email: string): Promise<SessionBody> {
    const registered = await request(application().server)
      .post('/api/v1/auth/register')
      .send({ email, password: ACCOUNT_PASSWORD });
    expect(registered.status).toBe(201);

    const loggedIn = await request(application().server).post(LOGIN).send({ email, password: ACCOUNT_PASSWORD });

    return loggedIn.body as SessionBody;
  }

  it('answers the login with a refresh token beside the access token', async () => {
    const session = await logIn('session-1@example.com');

    expect(session.accessToken).toEqual(expect.any(String));
    expect(session.refreshToken).toEqual(expect.any(String));
    expect(session.refreshToken).not.toBe(session.accessToken);
    expect(session.refreshTokenExpiresIn).toBeGreaterThan(session.expiresIn);
  });

  it('exchanges the refresh token for a fresh access token and its replacement', async () => {
    const session = await logIn('session-2@example.com');

    const refreshed = await request(application().server).post(REFRESH).send({ refreshToken: session.refreshToken });

    expect(refreshed.status).toBe(200);
    const renewed = refreshed.body as SessionBody;
    expect(renewed.accessToken).toEqual(expect.any(String));
    expect(renewed.refreshToken).toEqual(expect.any(String));
    expect(renewed.refreshToken).not.toBe(session.refreshToken);
    expect(renewed.refreshTokenExpiresIn).toBeGreaterThan(renewed.expiresIn);

    const current = await request(application().server).get(ME).set('Authorization', `Bearer ${renewed.accessToken}`);
    expect(current.status).toBe(200);
  });

  it('revokes the whole family when a spent refresh token is presented again', async () => {
    const session = await logIn('session-reuse@example.com');
    const first = await request(application().server).post(REFRESH).send({ refreshToken: session.refreshToken });
    const renewed = first.body as SessionBody;

    const reused = await request(application().server).post(REFRESH).send({ refreshToken: session.refreshToken });

    expect(reused.status).toBe(401);
    expect((reused.body as ErrorBody).code).toBe('invalid_credentials');

    const next = await request(application().server).post(REFRESH).send({ refreshToken: renewed.refreshToken });

    expect(next.status).toBe(401);
  });

  it('refuses a refresh token that was never issued', async () => {
    const response = await request(application().server)
      .post(REFRESH)
      .send({ refreshToken: 'a-refresh-token-that-was-never-issued' });

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).code).toBe('invalid_credentials');
  });

  it('refuses a refresh token whose moment has passed', async () => {
    const session = await logIn('session-expired@example.com');
    const current = await request(application().server).get(ME).set('Authorization', `Bearer ${session.accessToken}`);
    const account = current.body as { id: string };
    const expired = newRefreshToken();
    const dataSource = application().app.get(DataSource);

    await dataSource.query(
      "INSERT INTO refresh_tokens (owner_id, token_hash, expires_at, family_id) VALUES ($1, $2, now() - interval '1 minute', gen_random_uuid())",
      [account.id, hashRefreshToken(expired)],
    );

    const response = await request(application().server).post(REFRESH).send({ refreshToken: expired });

    expect(response.status).toBe(401);
    expect((response.body as ErrorBody).code).toBe('invalid_credentials');
  });

  it('refuses a body that carries no refresh token', async () => {
    const response = await request(application().server).post(REFRESH).send({});

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
    expect((response.body as ErrorBody).details?.[0]?.field).toBe('refreshToken');
  });

  it('refuses a refresh token that is not a string', async () => {
    const response = await request(application().server).post(REFRESH).send({ refreshToken: 42 });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('ends the session and the refresh token stops working', async () => {
    const session = await logIn('session-3@example.com');

    const ended = await request(application().server).post(LOGOUT).send({ refreshToken: session.refreshToken });

    expect(ended.status).toBe(204);
    expect(ended.text).toBe('');

    const refreshed = await request(application().server).post(REFRESH).send({ refreshToken: session.refreshToken });

    expect(refreshed.status).toBe(401);
    expect((refreshed.body as ErrorBody).code).toBe('invalid_credentials');
  });

  it('ends a session that is already ended the same way', async () => {
    const session = await logIn('session-4@example.com');

    const first = await request(application().server).post(LOGOUT).send({ refreshToken: session.refreshToken });
    const second = await request(application().server).post(LOGOUT).send({ refreshToken: session.refreshToken });

    expect(first.status).toBe(204);
    expect(second.status).toBe(204);
    expect(second.text).toBe('');
  });

  it('answers the same way for a token that was never issued', async () => {
    const response = await request(application().server)
      .post(LOGOUT)
      .send({ refreshToken: 'a-refresh-token-that-was-never-issued' });

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
  });

  it('leaves the access token that was issued beside it alone', async () => {
    const session = await logIn('session-5@example.com');

    await request(application().server).post(LOGOUT).send({ refreshToken: session.refreshToken });

    const current = await request(application().server).get(ME).set('Authorization', `Bearer ${session.accessToken}`);

    expect(current.status).toBe(200);
  });

  it('ends every session of the account with the access token', async () => {
    const email = 'session-all@example.com';
    const first = await logIn(email);
    const secondLogin = await request(application().server).post(LOGIN).send({ email, password: ACCOUNT_PASSWORD });
    const second = secondLogin.body as SessionBody;

    const ended = await request(application().server)
      .post(LOGOUT_ALL)
      .set('Authorization', `Bearer ${first.accessToken}`);

    expect(ended.status).toBe(204);

    for (const session of [first, second]) {
      const refreshed = await request(application().server).post(REFRESH).send({ refreshToken: session.refreshToken });

      expect(refreshed.status).toBe(401);
    }
  });

  it('refuses logout-all without a credential', async () => {
    const response = await request(application().server).post(LOGOUT_ALL);

    expect(response.status).toBe(401);
  });
});
