import request from 'supertest';
import { ACCOUNT_PASSWORD } from '../support/account';
import { registerIdentityApplication } from '../support/identity-application';

                                                                          
                                                                       
process.env['AUTH_MAX_FAILED_ATTEMPTS_PER_IP'] = '4';

const LOGIN = '/api/v1/auth/login';
const REGISTER = '/api/v1/auth/register';

interface ErrorBody {
  readonly code: string;
}

const application = registerIdentityApplication();

describe('the IP bound on login failures', () => {
  async function register(email: string): Promise<void> {
    const response = await request(application().server).post(REGISTER).send({ email, password: ACCOUNT_PASSWORD });

    expect(response.status).toBe(201);
  }

  async function aFailedLogin(email: string): Promise<request.Response> {
    return request(application().server).post(LOGIN).send({ email, password: 'a-wrong-password' });
  }

  it('counts failures across addresses from one machine', async () => {
    await register('ip-limit-one@example.com');
    await register('ip-limit-two@example.com');
    await register('ip-limit-three@example.com');

    for (const email of ['ip-limit-one@example.com', 'ip-limit-two@example.com']) {
      expect((await aFailedLogin(email)).status).toBe(401);
      expect((await aFailedLogin(email)).status).toBe(401);
    }

    const refused = await aFailedLogin('ip-limit-three@example.com');

    expect(refused.status).toBe(429);
    expect((refused.body as ErrorBody).code).toBe('rate_limited');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });
});
