import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { FailingRenderer } from '../support/job-worker';
import { registerTaskApplication } from '../support/task-application';

process.env['JOB_MAX_ATTEMPTS'] = '2';
process.env['JOB_BACKOFF_BASE_MS'] = '1';

const PASSWORD = 'a-long-enough-password';
const JOBS = '/api/v1/jobs';

interface JobBody {
  readonly id: string;
  readonly status: string;
  readonly attempts: number;
  readonly failureReason: string | null;
}

const application = registerTaskApplication({ renderer: new FailingRenderer() });

describe('the job that fails', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;
  let credential: string;

  beforeAll(async () => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);

    const registered = await commandBus.execute(new RegisterAccountCommand('job-failure@example.com', PASSWORD));

    credential = `Bearer ${tokens.issue({ id: registered.id, email: 'job-failure@example.com' }).accessToken}`;
  });

  it('reports the attempts it made and why it failed', async () => {
    const { app } = application();

    const accepted = await request(app.getHttpServer())
      .post(JOBS)
      .set('authorization', credential)
      .send({ kind: 'usage' });

    expect(accepted.status).toBe(202);

    const id = (accepted.body as JobBody).id;
    let body: JobBody | undefined;

    for (let attempt = 0; attempt < 100; attempt += 1) {
      const response = await request(app.getHttpServer()).get(`${JOBS}/${id}`).set('authorization', credential);

      body = response.body as JobBody;

      if (body.status !== 'pending' && body.status !== 'running') {
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    expect(body?.status).toBe('failed');
    expect(body?.attempts).toBe(2);
    expect(body?.failureReason).toContain('the document could not be drawn');
  });
});
