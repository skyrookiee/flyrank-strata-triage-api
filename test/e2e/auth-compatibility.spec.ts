import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const PUBLIC_INFO = '/api/v1/public/info';
const PROFILE = '/api/v1/protected/profile';

interface AccountBody {
  readonly id: string;
  readonly email: string;
  readonly createdAt: string;
}

const application = registerTaskApplication();

describe('the A4 compatibility routes', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;

  beforeAll(() => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
  });

  async function anAccount(): Promise<{ id: string; email: string; token: string }> {
    const email = `a4-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand(email, PASSWORD));
    const token = tokens.issue({ id: account.id, email }).accessToken;

    return { id: account.id, email, token };
  }

  it('answers the public route without a credential', async () => {
    const response = await request(application().app.getHttpServer()).get(PUBLIC_INFO);

    expect(response.status).toBe(200);
    expect((response.body as { message: string }).message).toContain('public');
  });

  it('refuses the profile without a credential and with a tampered one', async () => {
    const missing = await request(application().app.getHttpServer()).get(PROFILE);

    expect(missing.status).toBe(401);

    const { token } = await anAccount();
    const tampered = await request(application().app.getHttpServer())
      .get(PROFILE)
      .set('authorization', `Bearer ${token.slice(0, -2)}xx`);

    expect(tampered.status).toBe(401);
  });

  it('answers the profile of the account the token names', async () => {
    const account = await anAccount();

    const response = await request(application().app.getHttpServer())
      .get(PROFILE)
      .set('authorization', `Bearer ${account.token}`);

    expect(response.status).toBe(200);

    const body = response.body as AccountBody;
    expect(body.id).toBe(account.id);
    expect(body.email).toBe(account.email);
    expect(body.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
});
