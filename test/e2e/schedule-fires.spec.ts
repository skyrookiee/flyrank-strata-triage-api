import { CommandBus } from '@nestjs/cqrs';
import type { DataSource } from 'typeorm';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { buildTestDataSource } from '../support/database';
import { registerTaskApplication } from '../support/task-application';
import type { OutgoingMessage } from '../../src/capabilities/task-management/reporting/mail.service';

const PASSWORD = 'a-long-enough-password';
const SCHEDULES = '/api/v1/job-schedules';

const sent: OutgoingMessage[] = [];

const application = registerTaskApplication({
  mailTransport: {
    send: (message: OutgoingMessage) => {
      sent.push(message);

      return Promise.resolve();
    },
  },
});

interface ScheduleBody {
  readonly id: string;
  readonly name: string;
  readonly intervalMinutes: number | null;
  readonly cron: string | null;
  readonly deliver: string;
  readonly nextFireInWords: string;
  readonly nextFireAt: string;
}

async function credentialOf(email: string): Promise<string> {
  const { app } = application();
  const commandBus = app.get(CommandBus);
  const tokens = app.get(TokenService);

  const registered = await commandBus.execute(new RegisterAccountCommand(email, PASSWORD));
  const token = tokens.issue({ id: registered.id, email });

  return `Bearer ${token.accessToken}`;
}

   
                                                             
  
                                                                            
                                                  
   
async function waitFor(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    if (condition()) {
      return;
    }

    await new Promise((resolve) => setTimeout(resolve, 20));
  }

  throw new Error('the work was still waiting after the suite waited for it');
}

describe('the schedule that fires and sends', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = buildTestDataSource();
    await dataSource.initialize();
  });

  afterAll(async () => {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('fires the schedule, draws the report and sends the link', async () => {
    const credential = await credentialOf('schedule-fires@example.com');

    const created = await request(application().app.getHttpServer())
      .post(SCHEDULES)
      .set('authorization', credential)
      .send({ name: 'report', cron: '0 8 * * 1', deliver: 'email' });

    expect(created.status).toBe(201);

    const body = created.body as ScheduleBody;

    expect(body.cron).toBe('0 8 * * 1');
    expect(body.deliver).toBe('email');
    expect(body.nextFireInWords).toBe('every Monday at 08:00');

    await dataSource.query("UPDATE job_schedules SET next_fire_at = now() - interval '1 second' WHERE id = $1", [
      body.id,
    ]);

    await waitFor(() => sent.some((message) => message.to === 'schedule-fires@example.com'));

    const message = sent.find((entry) => entry.to === 'schedule-fires@example.com');

    expect(message?.text).toContain('/api/v1/reports/');
    expect(message?.text).not.toContain('%PDF');
  });
});
