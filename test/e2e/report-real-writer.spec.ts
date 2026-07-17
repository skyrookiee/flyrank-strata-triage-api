import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { buildTestDataSource } from '../support/database';
import { readPdfPages } from '../support/pdf-document';
import { registerTaskApplication } from '../support/task-application';

const PASSWORD = 'a-long-enough-password';
const EMAIL = 'real-writer@example.com';
const TASKS = '/api/v1/tasks';
const REPORTS = '/api/v1/reports';

const ATTEMPTS = 80;

interface ReportBody {
  readonly id: string;
}

interface TaskBody {
  readonly id: string;
}

const application = registerTaskApplication({ keepTheRealRenderer: true });

describe('the report the real writer draws', () => {
  let dataSource: DataSource;
  let credential: string;

  beforeAll(async () => {
    const { app } = application();
    const commandBus = app.get(CommandBus);
    const tokens = app.get(TokenService);

    const registered = await commandBus.execute(new RegisterAccountCommand(EMAIL, PASSWORD));
    const token = tokens.issue({ id: registered.id, email: EMAIL });
    credential = `Bearer ${token.accessToken}`;

    const created = await request(app.getHttpServer())
      .post(TASKS)
      .set('authorization', credential)
      .send({ title: 'A task to report on' });
    const taskId = (created.body as TaskBody).id;

    dataSource = buildTestDataSource();
    await dataSource.initialize();
    await recordAttempts(taskId);
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  async function recordAttempts(taskId: string): Promise<void> {
    const recordedAt = new Date(Date.now() - 60_000);

    for (let index = 0; index < ATTEMPTS; index += 1) {
      await dataSource.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, model, prompt_version, input_tokens, output_tokens, duration_ms, created_at) VALUES ($1, 'success', 'bug', 'high', 0.9, 'because', 'a-model', 'a-version', $2, $3, $4, $5)`,
        [taskId, 100 + index, 20 + index, 120 + index, recordedAt.toISOString()],
      );
    }
  }

  it('writes a document that opens, runs past one page and repeats its table header', async () => {
    const { app } = application();

    const created = await request(app.getHttpServer()).post(REPORTS).set('authorization', credential).send({});

    expect(created.status).toBe(201);

    const body = created.body as ReportBody;
    const document = await request(app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);

    expect(document.status).toBe(200);
    expect(document.headers['content-type']).toContain('application/pdf');

    const bytes = document.body as Buffer;

    expect(bytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    const pages = readPdfPages(bytes);

    expect(pages.length).toBeGreaterThan(1);

    const reached = pages.filter((page) => page.includes('Ref'));

    expect(reached.length).toBeGreaterThan(1);

    for (const page of reached) {
      expect(page).toContain('Status');
    }
  });
});
