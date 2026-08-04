import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';

                                                                        
                                                                     
process.env['METRICS_PUBLIC'] = 'false';

const PASSWORD = 'a-long-enough-password';
const METRICS = '/api/v1/metrics';

const application = registerTaskApplication();

describe('the metrics when visibility is private', () => {
  let commandBus: CommandBus;
  let tokens: TokenService;

  beforeAll(() => {
    const { app } = application();
    commandBus = app.get(CommandBus);
    tokens = app.get(TokenService);
  });

  afterAll(() => {
    process.env['METRICS_PUBLIC'] = 'true';
  });

  it('refuses the scrape without a credential', async () => {
    const response = await request(application().app.getHttpServer()).get(METRICS);

    expect(response.status).toBe(401);
    expect((response.body as { code: string }).code).toBe('unauthorized');
  });

  it('answers the scrape for a valid bearer token', async () => {
    const account = await commandBus.execute<{ id: string }>(
      new RegisterAccountCommand('private-metrics@example.com', PASSWORD),
    );
    const token = tokens.issue({ id: account.id, email: 'private-metrics@example.com' }).accessToken;

    const response = await request(application().app.getHttpServer())
      .get(METRICS)
      .set('authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.text).toContain('strata_gauge_queue_depth');
  });
});
