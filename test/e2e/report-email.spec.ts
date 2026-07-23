import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const REPORTS = '/api/v1/reports';

const application = registerTaskApplication();

async function credentialOf(email: string): Promise<string> {
  const { app } = application();
  const commandBus = app.get(CommandBus);
  const tokens = app.get(TokenService);

  const registered = await commandBus.execute(new RegisterAccountCommand(email, PASSWORD));
  const token = tokens.issue({ id: registered.id, email });

  return `Bearer ${token.accessToken}`;
}

describe('the route that emails a report', () => {
  it('refuses to send when the service does not send messages', async () => {
    const credential = await credentialOf('reporter-email@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as { readonly id: string };

    const emailed = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({});

    expect(emailed.status).toBeGreaterThanOrEqual(400);
  });

  it('refuses an address that is not an address', async () => {
    const credential = await credentialOf('reporter-email-address@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as { readonly id: string };

    const emailed = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({ to: 'not-an-address' });

    expect(emailed.status).toBe(400);
  });

  it('finds no report of another account to email', async () => {
    const credential = await credentialOf('reporter-email-owner@example.com');
    const other = await credentialOf('reporter-email-stranger@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as { readonly id: string };

    const emailed = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', other)
      .send({});

    expect(emailed.status).toBe(404);
  });
});
