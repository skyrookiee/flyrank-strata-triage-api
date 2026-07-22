import request from 'supertest';
import { registerTaskApplication } from '../support/task-application';

const application = registerTaskApplication();

describe('the measurements of the service', () => {
  it('answers with the measurements of the process', async () => {
    const response = await request(application().app.getHttpServer()).get('/api/v1/metrics');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('strata_uptime_seconds');
  });

  it('counts the requests it answered', async () => {
    await request(application().app.getHttpServer()).get('/api/v1/health');

    const response = await request(application().app.getHttpServer()).get('/api/v1/metrics');

    expect(response.text).toContain('strata_http_requests_total');
    expect(response.text).toContain('health');
    expect(response.text).toContain('status="200"');
  });
});
