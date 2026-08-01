import request from 'supertest';
import { registerTaskApplication } from '../support/task-application';

const application = registerTaskApplication();

describe('the decision flow page', () => {
  it('answers the editor as a public page from the same process', async () => {
    const response = await request(application().app.getHttpServer()).get('/flow/');

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.text).toContain('Strata decision flow');
    expect(response.text).toContain('/flow/assets/');
  });

  it('serves the built script and styles the page names', async () => {
    const index = await request(application().app.getHttpServer()).get('/flow/');
    const scripts = [...index.text.matchAll(/src="([^"]+\.js)"/g)].map((match) => match[1] as string);
    const styles = [...index.text.matchAll(/href="([^"]+\.css)"/g)].map((match) => match[1] as string);

    expect(scripts).toHaveLength(1);
    expect(styles).toHaveLength(1);

    const script = await request(application().app.getHttpServer()).get(scripts[0] as string);

    expect(script.status).toBe(200);
    expect(script.headers['content-type']).toContain('javascript');

    const style = await request(application().app.getHttpServer()).get(styles[0] as string);

    expect(style.status).toBe(200);
    expect(style.headers['content-type']).toContain('css');
  });

  it('falls back to the page for a route the editor owns', async () => {
    const response = await request(application().app.getHttpServer()).get('/flow/workflows/anything');

    expect(response.status).toBe(200);
    expect(response.text).toContain('Strata decision flow');
  });
});
