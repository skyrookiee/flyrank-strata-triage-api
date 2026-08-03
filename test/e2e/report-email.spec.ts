import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';
import type { OutgoingMessage } from '../../src/capabilities/task-management/reporting/mail.service';

const PASSWORD = 'a-long-enough-password';
const REPORTS = '/api/v1/reports';

const sent: OutgoingMessage[] = [];

const application = registerTaskApplication({
  mailTransport: {
    send: (message: OutgoingMessage) => {
      sent.push(message);

      return Promise.resolve();
    },
  },
});

async function credentialOf(email: string): Promise<string> {
  const { app } = application();
  const commandBus = app.get(CommandBus);
  const tokens = app.get(TokenService);

  const registered = await commandBus.execute(new RegisterAccountCommand(email, PASSWORD));
  const token = tokens.issue({ id: registered.id, email });

  return `Bearer ${token.accessToken}`;
}

describe('the route that emails a report', () => {
  it('sends the link of the report to the account', async () => {
    const credential = await credentialOf('reporter-sends@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as { readonly id: string };

    const emailed = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({});

    expect(emailed.status).toBe(202);

    const message = sent[sent.length - 1];

    expect(message?.to).toBe('reporter-sends@example.com');
    expect(message?.text).toContain(`/api/v1/reports/${body.id}/file`);
    expect(message?.text).not.toContain('%PDF');
  });

  it('sends the link to the address the caller names', async () => {
    const credential = await credentialOf('reporter-sends-to@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as { readonly id: string };

    const emailed = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({ to: 'someone@example.com' });

    expect(emailed.status).toBe(202);
    expect(sent[sent.length - 1]?.to).toBe('someone@example.com');
  });

  it('sends one message for a repeated request to the same address', async () => {
    const credential = await credentialOf('reporter-once@example.com');
    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as { readonly id: string };
    const before = sent.filter((message) => message.to === 'once@example.com').length;

    const first = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({ to: 'once@example.com' });

    expect(first.status).toBe(202);
    const afterFirst = sent.filter((message) => message.to === 'once@example.com').length;

    expect(afterFirst).toBe(before + 1);

    const second = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({ to: 'once@example.com' });

    expect(second.status).toBe(202);
    expect(sent.filter((message) => message.to === 'once@example.com').length).toBe(afterFirst);
  });

  it('refuses to email a report that is still pending', async () => {
    const credential = await credentialOf('reporter-pending@example.com');
    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ later: true });
    const body = created.body as { readonly id: string; state: string };
    const before = sent.length;

    expect(body.state).toBe('pending');

    const emailed = await request(application().app.getHttpServer())
      .post(`${REPORTS}/${body.id}/email`)
      .set('authorization', credential)
      .send({});

    expect(emailed.status).toBe(409);
    expect((emailed.body as { code: string }).code).toBe('report_not_ready');
    expect(sent.length).toBe(before);
  });
});
