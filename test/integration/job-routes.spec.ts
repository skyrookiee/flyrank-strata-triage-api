import type { INestApplication } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { JobWorker } from '../../src/capabilities/task-management/jobs/job-worker';
import { createApplication } from '../support/application';
import { ProviderTestingModule } from '../support/provider-testing.module';

   
                                              
  
                                                                                 
                                                                                
                                                                              
                                                              
  
                                                                              
                                          
   

const PASSWORD = 'a-long-enough-password';
const JOBS = '/api/v1/jobs';

interface JobStepBody {
  readonly position: number;
  readonly name: string;
  readonly state: string;
  readonly failureReason: string | null;
  readonly finishedAt: string | null;
}

interface JobBody {
  readonly id: string;
  readonly status: string;
  readonly kind: string;
  readonly attempts: number;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly reportId: string | null;
  readonly failureReason: string | null;
  readonly steps: readonly JobStepBody[];
}

interface ErrorBody {
  readonly code: string;
  readonly details?: readonly { field: string; message: string }[];
}

describe('the job route against the database', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let tokens: TokenService;
  let worker: JobWorker;

  beforeAll(async () => {
    app = await createApplication([ProviderTestingModule]);
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
    worker = app.get(JobWorker);
  });

  afterAll(async () => {
    await app.close();
  });

  async function credentialOf(email: string): Promise<string> {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand(email, PASSWORD));

    return `Bearer ${tokens.issue({ id: account.id, email }).accessToken}`;
  }

  async function drain(): Promise<void> {
    while (await worker.runOnce()) {
                                                                           
    }
  }

  async function admit(credential: string, body: unknown = { kind: 'usage' }): Promise<JobBody> {
    await drain();

    const response = await request(app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send(body as object);

    expect(response.status).toBe(202);

    return response.body as JobBody;
  }

  it('accepts the work and answers at once', async () => {
    const credential = await credentialOf('job-accepts@example.com');

    const response = await request(app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });

    expect(response.status).toBe(202);
    expect(response.headers['location']).toBe(`${JOBS}/${(response.body as JobBody).id}`);

    const body = response.body as JobBody;

    expect(body.status).toBe('pending');
    expect(body.kind).toBe('usage');
    expect(body.attempts).toBe(0);
    expect(body.startedAt).toBeNull();
    expect(body.completedAt).toBeNull();
    expect(body.reportId).toBeNull();
    expect(body.failureReason).toBeNull();
    expect(body.steps).toEqual([]);
  });

  it('answers with the work once the worker has done it', async () => {
    const credential = await credentialOf('job-done@example.com');
    const admitted = await admit(credential);

    expect(await worker.runOnce()).toBe(true);
    const response = await request(app.getHttpServer()).get(`${JOBS}/${admitted.id}`).set('authorization', credential);

    expect(response.status).toBe(200);

    const body = response.body as JobBody;

    expect(body.status).toBe('done');
    expect(body.attempts).toBe(1);
    expect(body.reportId).not.toBeNull();
    expect(body.failureReason).toBeNull();
    expect(body.startedAt).not.toBeNull();
    expect(body.completedAt).not.toBeNull();
    expect(body.steps.map((step) => step.name)).toEqual(['read', 'draw', 'record']);
    expect(body.steps.every((step) => step.state === 'done')).toBe(true);
    expect(body.steps.every((step) => step.finishedAt !== null)).toBe(true);
  });

  it('refuses a request that does not name the report', async () => {
    const credential = await credentialOf('job-unnamed@example.com');

    const response = await request(app.getHttpServer()).post(JOBS).set('authorization', credential).send({});

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
    expect((response.body as ErrorBody).details?.[0]?.field).toBe('kind');
  });

  it('refuses a request that names a report the service does not make', async () => {
    const credential = await credentialOf('job-unknown-kind@example.com');

    const response = await request(app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'spending' });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('refuses a request that carries a field the request does not have', async () => {
    const credential = await credentialOf('job-extra-field@example.com');

    const response = await request(app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage', owner: 'someone-else' });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('refuses a request whose force is not true or false', async () => {
    const credential = await credentialOf('job-bad-force@example.com');

    const response = await request(app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage', force: 'yes' });

    expect(response.status).toBe(400);
    expect((response.body as ErrorBody).code).toBe('validation_failed');
  });

  it('refuses a body that is not an object', async () => {
    const credential = await credentialOf('job-not-an-object@example.com');

    const listed = await request(app.getHttpServer()).post(JOBS).set('authorization', credential).send([]);

    expect(listed.status).toBe(400);

    const text = await request(app.getHttpServer()).post(JOBS).set('authorization', credential).send('a report please');

    expect(text.status).toBe(400);
    expect((text.body as ErrorBody).code).toBe('validation_failed');
  });

  it('finds no work that does not exist', async () => {
    const credential = await credentialOf('job-missing@example.com');

    const response = await request(app.getHttpServer())
      .get(`${JOBS}/0d2f6a1c-1111-2222-3333-444455556666`)
      .set('authorization', credential);

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('job_not_found');
  });

  it('finds no work that belongs to another account', async () => {
    const owner = await credentialOf('job-owner@example.com');
    const stranger = await credentialOf('job-stranger@example.com');
    const admitted = await admit(owner);

    const response = await request(app.getHttpServer()).get(`${JOBS}/${admitted.id}`).set('authorization', stranger);

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('job_not_found');
  });

  it('refuses a request without a credential', async () => {
    const response = await request(app.getHttpServer()).post(JOBS).send({ kind: 'usage' });

    expect(response.status).toBe(401);
  });
});
