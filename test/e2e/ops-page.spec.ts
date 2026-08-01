import request from 'supertest';
import { registerTaskApplication } from '../support/task-application';

const OPS = '/api/v1/ops';

const application = registerTaskApplication();

describe('the operations page', () => {
  it('answers as a public HTML page', async () => {
    const response = await request(application().app.getHttpServer()).get(OPS);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('Strata operations');
    expect(response.text).toContain('Queue depth');
    expect(response.text).toContain('Bearer token');
    expect(response.text).toContain('/api/v1/metrics');
    expect(response.text).toContain('/api/v1/jobs');
  });

  it('keeps the token in the operator’s session and not in the document', async () => {
    const response = await request(application().app.getHttpServer()).get(OPS);

    expect(response.text).toContain("sessionStorage.getItem('strata-token')");
    expect(response.text).not.toMatch(/Bearer [A-Za-z0-9._-]{20,}/);
  });
});
