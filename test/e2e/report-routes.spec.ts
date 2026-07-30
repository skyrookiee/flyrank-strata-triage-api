import { CommandBus } from '@nestjs/cqrs';
import request from 'supertest';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { registerTaskApplication } from '../support/task-application';
import { readPdfPages } from '../support/pdf-document';

const PASSWORD = 'a-long-enough-password';
const REPORTS = '/api/v1/reports';

interface ReportBody {
  readonly id: string;
  readonly kind: string;
  readonly day: string;
  readonly file: string;
  readonly generatedAt: string;
  readonly byteSize: number;
  readonly state: string;
  readonly period: {
    readonly from: string;
    readonly to: string;
  };
}

interface ErrorBody {
  readonly code: string;
  readonly message: string;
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

describe('the report routes', () => {
  it('makes the report of the account and answers with its link', async () => {
    const credential = await credentialOf('reporter-makes@example.com');

    const response = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});

    expect(response.status).toBe(201);

    const body = response.body as ReportBody;

    expect(body.kind).toBe('usage');
    expect(body.day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(body.file).toBe(`/api/v1/reports/${body.id}/file`);
    expect(body.byteSize).toBeGreaterThan(0);
  });

  it('answers at once with a report that is still being drawn', async () => {
    const credential = await credentialOf('reporter-later@example.com');

    const response = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ later: true });

    expect(response.status).toBe(202);
    expect(response.headers['retry-after']).toBe('2');

    const body = response.body as ReportBody;

    expect(body.state).toBe('pending');
    expect(body.byteSize).toBe(0);
  });

  it('says that the document of a report that is still being drawn is not there yet', async () => {
    const credential = await credentialOf('reporter-later-file@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ later: true });
    const body = created.body as ReportBody;

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);

    expect(document.status).toBe(409);
    expect((document.body as { code: string }).code).toBe('report_not_ready');
  });

  it('serves the document by the link the answer carries', async () => {
    const credential = await credentialOf('reporter-download@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);

    expect(document.status).toBe(200);
    expect(document.headers['content-type']).toContain('application/pdf');
    expect(document.body.subarray(0, 5).toString('latin1')).toBe('%PDF-');
  });

  it('serves the document with the headers a browser needs', async () => {
    const credential = await credentialOf('reporter-headers@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);

    expect(document.status).toBe(200);
    expect(document.headers['content-length']).toBe(String(body.byteSize));
    expect(document.headers['content-disposition']).toContain('inline');
    expect(document.headers['content-disposition']).toContain(`strata-usage-${body.day}-`);
    expect(document.headers['etag']).toBe(`"${body.id}"`);
    expect(document.headers['last-modified']).toBeDefined();
    expect(document.headers['cache-control']).toContain('immutable');
  });

  it('offers the document as a file to keep when the caller asks for it', async () => {
    const credential = await credentialOf('reporter-download-name@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file?download=1`)
      .set('authorization', credential);

    expect(document.status).toBe(200);
    expect(document.headers['content-disposition']).toContain('attachment');
    expect(document.headers['content-disposition']).toContain('.pdf');
  });

  it('answers with the reports of the account, newest first', async () => {
    const credential = await credentialOf('reporter-list@example.com');

    const first = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const second = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ force: true });

    const listed = await request(application().app.getHttpServer()).get(REPORTS).set('authorization', credential);

    expect(listed.status).toBe(200);

    const page = listed.body as { readonly items: readonly ReportBody[]; readonly total: number };

    expect(page.total).toBe(2);
    expect(page.items).toHaveLength(2);
    expect(page.items[0]?.id).toBe((second.body as ReportBody).id);
    expect(page.items[1]?.id).toBe((first.body as ReportBody).id);
  });

  it('finds no report of another account in the list', async () => {
    const credential = await credentialOf('reporter-list-owner@example.com');
    const other = await credentialOf('reporter-list-stranger@example.com');

    await request(application().app.getHttpServer()).post(REPORTS).set('authorization', credential).send({});

    const listed = await request(application().app.getHttpServer()).get(REPORTS).set('authorization', other);

    const page = listed.body as { readonly items: readonly ReportBody[]; readonly total: number };

    expect(page.total).toBe(0);
    expect(page.items).toHaveLength(0);
  });

  it('refuses a list that names a parameter it does not have', async () => {
    const credential = await credentialOf('reporter-list-parameter@example.com');

    const listed = await request(application().app.getHttpServer())
      .get(`${REPORTS}?order=desc`)
      .set('authorization', credential);

    expect(listed.status).toBe(400);
  });

  it('removes a report and its document', async () => {
    const credential = await credentialOf('reporter-removes@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const removed = await request(application().app.getHttpServer())
      .delete(`/api/v1/reports/${body.id}`)
      .set('authorization', credential);

    expect(removed.status).toBe(204);

    const read = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}`)
      .set('authorization', credential);

    expect(read.status).toBe(404);

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);

    expect(document.status).toBe(404);
  });

  it('removes no report of another account', async () => {
    const credential = await credentialOf('reporter-keeps@example.com');
    const other = await credentialOf('reporter-stranger-removes@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const removed = await request(application().app.getHttpServer())
      .delete(`/api/v1/reports/${body.id}`)
      .set('authorization', other);

    expect(removed.status).toBe(404);

    const read = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}`)
      .set('authorization', credential);

    expect(read.status).toBe(200);
  });

  it('covers the days the caller names', async () => {
    const credential = await credentialOf('reporter-days@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ days: 7 });
    const body = created.body as ReportBody;

    expect(created.status).toBe(201);

    const days = (new Date(body.period.to).getTime() - new Date(body.period.from).getTime()) / (24 * 60 * 60 * 1000);

    expect(days).toBe(7);
  });

  it('covers the period the caller names', async () => {
    const credential = await credentialOf('reporter-period@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z' });
    const body = created.body as ReportBody;

    expect(created.status).toBe(201);
    expect(body.period.from).toBe('2026-10-01T00:00:00.000Z');
    expect(body.period.to).toBe('2026-10-08T00:00:00.000Z');
  });

  it('makes a report of one period beside the report of another', async () => {
    const credential = await credentialOf('reporter-two-periods@example.com');

    const week = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ days: 7 });
    const month = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ days: 30 });

    expect(week.status).toBe(201);
    expect(month.status).toBe(201);
    expect((month.body as ReportBody).id).not.toBe((week.body as ReportBody).id);
  });

  it('refuses a period the service will not count', async () => {
    const credential = await credentialOf('reporter-long-period@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ days: 91 });

    expect(created.status).toBe(400);
  });

  it('refuses a period that ends before it begins', async () => {
    const credential = await credentialOf('reporter-backwards-period@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ from: '2026-10-08T00:00:00.000Z', to: '2026-10-01T00:00:00.000Z' });

    expect(created.status).toBe(400);
  });

  it('exports the attempts of a report as a table of values', async () => {
    const credential = await credentialOf('reporter-export@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const exported = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/export`)
      .set('authorization', credential);

    expect(exported.status).toBe(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.headers['content-disposition']).toContain('.csv');
    expect(exported.text).toContain('ref,when,status,category,model');
  });

  it('finds no report of another account to export', async () => {
    const credential = await credentialOf('reporter-export-owner@example.com');
    const other = await credentialOf('reporter-export-stranger@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const exported = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/export`)
      .set('authorization', other);

    expect(exported.status).toBe(404);
  });

  it('makes a report of the work of the account when the caller asks for it', async () => {
    const credential = await credentialOf('reporter-operations@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ kind: 'operations' });
    const body = created.body as ReportBody;

    expect(created.status).toBe(201);
    expect(body.kind).toBe('operations');

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);
    const pages = readPdfPages(document.body as Buffer);

    expect(pages.join('\n')).toContain('Workflow runs');
  });

  it('names the work of the account in the report of the work', async () => {
    const credential = await credentialOf('reporter-operations-work@example.com');

    await request(application().app.getHttpServer()).post('/api/v1/tasks').set('authorization', credential).send({
      title: 'A task that is late',
      description: 'A body',
      dueAt: '2020-10-29T12:00:00.000Z',
    });
    await request(application().app.getHttpServer()).post('/api/v1/tasks').set('authorization', credential).send({
      title: 'A task that is in hand',
      description: 'A body',
    });

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ kind: 'operations' });
    const body = created.body as ReportBody;

    expect(created.status).toBe(201);

    const document = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}/file`)
      .set('authorization', credential);
    const pages = readPdfPages(document.body as Buffer);

    expect(pages.join('\n')).toContain('The tasks that are late');
    expect(pages.join('\n')).toContain('In hand');
  });

  it('refuses a kind of report the service does not make', async () => {
    const credential = await credentialOf('reporter-unknown-kind@example.com');

    const response = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ kind: 'digest' });

    expect(response.status).toBe(400);
  });

  it('answers with the metadata of one report', async () => {
    const credential = await credentialOf('reporter-metadata@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const read = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}`)
      .set('authorization', credential);

    expect(read.status).toBe(200);

    const metadata = read.body as ReportBody;

    expect(metadata.id).toBe(body.id);
    expect(metadata.kind).toBe('usage');
    expect(metadata.file).toBe(`/api/v1/reports/${body.id}/file`);
    expect(metadata.period.from).toBeDefined();
    expect(metadata.period.to).toBeDefined();
  });

  it('finds no report of another account', async () => {
    const credential = await credentialOf('reporter-owner@example.com');
    const other = await credentialOf('reporter-stranger@example.com');

    const created = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const body = created.body as ReportBody;

    const read = await request(application().app.getHttpServer())
      .get(`/api/v1/reports/${body.id}`)
      .set('authorization', other);

    expect(read.status).toBe(404);
    expect((read.body as ErrorBody).code).toBe('report_not_found');
  });

  it('answers a second request of the day with the report that holds it', async () => {
    const credential = await credentialOf('reporter-once@example.com');

    const first = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const second = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect((second.body as ReportBody).id).toBe((first.body as ReportBody).id);
  });

  it('makes a new report when the caller forces one', async () => {
    const credential = await credentialOf('reporter-forced@example.com');

    const first = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({});
    const forced = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ force: true });

    expect(forced.status).toBe(201);
    expect((forced.body as ReportBody).id).not.toBe((first.body as ReportBody).id);
  });

  it('finds no report that does not exist', async () => {
    const credential = await credentialOf('reporter-missing@example.com');

    const response = await request(application().app.getHttpServer())
      .get('/api/v1/reports/0d2f6a1c-1111-2222-3333-444455556666/file')
      .set('authorization', credential);

    expect(response.status).toBe(404);
    expect((response.body as ErrorBody).code).toBe('report_not_found');
  });

  it('refuses a report request without a credential', async () => {
    const response = await request(application().app.getHttpServer()).post(REPORTS).send({});

    expect(response.status).toBe(401);
  });

  it('refuses a report request that names a member it does not have', async () => {
    const credential = await credentialOf('reporter-unknown-member@example.com');

    const response = await request(application().app.getHttpServer())
      .post(REPORTS)
      .set('authorization', credential)
      .send({ digest: 'a digest' });

    expect(response.status).toBe(400);
  });
});
