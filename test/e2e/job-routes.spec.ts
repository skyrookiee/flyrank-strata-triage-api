import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const JOBS = '/api/v1/jobs';

interface JobBody {
  readonly id: string;
  readonly status: string;
  readonly kind: string;
  readonly attempts: number;
  readonly reportId: string | null;
  readonly failureReason: string | null;
}

interface ErrorBody {
  readonly code: string;
}

const application = registerTaskApplication();

async function credentialOf(email: string): Promise<string> {
  const { app } = application();
  const commandBus = app.get(CommandBus);
  const tokens = app.get(TokenService);

  const registered = await commandBus.execute(new RegisterAccountCommand(email, PASSWORD));
  const token = tokens.issue({ id: registered.id, email });

  return `Bearer ${token.accessToken}`;
}

async function readUntilSettled(credential: string, id: string): Promise<JobBody> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const response = await request(application().app.getHttpServer())
      .get(`${JOBS}/${id}`)
      .set('authorization', credential);

    const body = response.body as JobBody;

    if (body.status !== 'pending' && body.status !== 'running') {
      return body;
    }

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  throw new Error('the work was still waiting after the suite waited for it');
}

describe('the job routes', () => {
  it('accepts the work and answers at once', async () => {
    const credential = await credentialOf('job-admits@example.com');

    const response = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });

    expect(response.status).toBe(202);

    const body = response.body as JobBody;

    expect(body.status).toBe('pending');
    expect(body.kind).toBe('usage');
    expect(body.attempts).toBe(0);
    expect(response.headers['location']).toBe(`/api/v1/jobs/${body.id}`);
  });

  it('reports the work as waiting and then as done', async () => {
    const credential = await credentialOf('job-done@example.com');

    const accepted = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });
    const body = accepted.body as JobBody;

    const settled = await readUntilSettled(credential, body.id);

    expect(settled.status).toBe('done');
    expect(settled.attempts).toBe(1);
    expect(settled.reportId).not.toBeNull();
    expect(settled.failureReason).toBeNull();
  });

  it('serves the document the work produced', async () => {
    const credential = await credentialOf('job-document@example.com');

    const accepted = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });
    const body = accepted.body as JobBody;

    const settled = await readUntilSettled(credential, body.id);

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${settled.reportId as string}/file`)
      .set('authorization', credential);

    expect(document.status).toBe(200);
    expect(document.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('finds no work that does not exist', async () => {
    const credential = await credentialOf('job-missing@example.com');

    const response = await request(application().app.getHttpServer())
      .get(`${JOBS}/0d2f6a1c-1111-2222-3333-444455556666`)
      .set('authorization', credential);

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('job_not_found');
  });

  it('finds no work that belongs to another account', async () => {
    const owner = await credentialOf('job-owner@example.com');
    const stranger = await credentialOf('job-stranger@example.com');

    const accepted = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', owner)
      .send({ kind: 'usage' });
    const body = accepted.body as JobBody;

    const response = await request(application().app.getHttpServer())
      .get(`${JOBS}/${body.id}`)
      .set('authorization', stranger);

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('job_not_found');
  });

  it('refuses a request that does not name the report', async () => {
    const credential = await credentialOf('job-unnamed@example.com');

    const response = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({});

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('answers with the work the account admitted, newest first', async () => {
    const credential = await credentialOf('jobs-list@example.com');

    const first = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });
    const second = await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });

    expect(first.status).toBe(202);
    expect(second.status).toBe(202);

    const listed = await request(application().app.getHttpServer()).get(JOBS).set('authorization', credential);

    expect(listed.status).toBe(200);

    const page = listed.body as {
      readonly items: readonly { readonly id: string }[];
      readonly total: number;
    };

    expect(page.total).toBe(2);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]?.id).toBe((second.body as JobBody).id);
  });

  it('finds no work of another account in the list', async () => {
    const credential = await credentialOf('jobs-list-owner@example.com');
    const other = await credentialOf('jobs-list-stranger@example.com');

    await request(application().app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });

    const listed = await request(application().app.getHttpServer()).get(JOBS).set('authorization', other);

    const page = listed.body as { readonly items: readonly unknown[]; readonly total: number };

    expect(page.total).toBe(0);
    expect(page.items).toHaveLength(0);
  });

  it('refuses a request without a credential', async () => {
    const response = await request(application().app.getHttpServer()).post(JOBS).send({ kind: 'usage' });

    expect(response.status).toBe(401);
  });
});
