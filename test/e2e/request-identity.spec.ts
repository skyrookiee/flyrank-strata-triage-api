import { ensureBuilt, freePort, startService, waitForRequestRecords } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';

interface Envelope {
  readonly code: string;
  readonly requestId: string;
}

describe('the request identity over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers a failing request with one identifier in the header, in the envelope and in every record', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, { method: 'POST' });
    const envelope = (await response.json()) as Envelope;

    expect(response.status).toBe(405);
    expect(envelope.code).toBe('method_not_allowed');
    expect(response.headers.get('X-Request-Id')).toBe(envelope.requestId);

    await waitForRequestRecords(service, envelope.requestId, 1);

    const records = service.records().filter((record) => record.requestId === envelope.requestId);
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.requestId).toBe(envelope.requestId);
    }
  });

  it('answers a path that matches no route with an identifier and one request record', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/does-not-exist`);
    const envelope = (await response.json()) as Envelope;

    expect(response.status).toBe(404);
    expect(envelope.code).toBe('route_not_found');
    expect(response.headers.get('X-Request-Id')).toBe(envelope.requestId);

    const records = await waitForRequestRecords(service, envelope.requestId, 1);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ method: 'GET', route: '/api/v1/does-not-exist', statusCode: 404 });
  });

  it('returns a caller-supplied identifier unchanged', async () => {
    const supplied = 'aB3.dE4:fG5_hI6-jK7lM8nO9pQ0rS1tU2vW3xY4zA5bC6';

    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/does-not-exist`, {
      headers: { 'X-Request-Id': supplied },
    });
    const envelope = (await response.json()) as Envelope;

    expect(response.headers.get('X-Request-Id')).toBe(supplied);
    expect(envelope.requestId).toBe(supplied);
  });

  it('discards a caller-supplied identifier that is not allowed', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/does-not-exist`, {
      headers: { 'X-Request-Id': 'bad value with spaces' },
    });
    const envelope = (await response.json()) as Envelope;

    expect(response.headers.get('X-Request-Id')).toMatch(/^req_[0-9A-Z]{26}$/);
    expect(envelope.requestId).toBe(response.headers.get('X-Request-Id'));
  });

  it('gives two requests different identifiers', async () => {
    const first = await fetch(`http://127.0.0.1:${service.port}/api/v1`);
    const second = await fetch(`http://127.0.0.1:${service.port}/api/v1`);

    expect(first.headers.get('X-Request-Id')).not.toBe(second.headers.get('X-Request-Id'));
  });

  it('gives every response of a mixed request set an identifier and one request record', async () => {
    const responses = await Promise.all([
      fetch(`http://127.0.0.1:${service.port}/api/v1`),
      fetch(`http://127.0.0.1:${service.port}/api/v1`, { method: 'POST' }),
      fetch(`http://127.0.0.1:${service.port}/api/v1/does-not-exist`),
    ]);

    for (const response of responses) {
      const requestId = response.headers.get('X-Request-Id');
      expect(requestId).not.toBeNull();
      expect(requestId).not.toBe('');

      const records = await waitForRequestRecords(service, requestId ?? '', 1);
      expect(records).toHaveLength(1);
    }
  });
});
