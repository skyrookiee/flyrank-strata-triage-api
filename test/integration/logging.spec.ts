import { REDACTION_MARKER } from '../../src/capabilities/service-runtime/logging/logging-options';
import { ensureBuilt, freePort, startService, waitForRequestRecords } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';

describe('the records the running service writes', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('keeps a bearer token and a cookie out of the record and marks where they were', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, {
      headers: {
        authorization: 'Bearer a-secret-bearer-token',
        cookie: 'session=a-secret-cookie-value',
      },
    });
    await waitForRequestRecords(service, response.headers.get('X-Request-Id') ?? '', 1);

    const output = service.output();

    expect(output).not.toContain('a-secret-bearer-token');
    expect(output).not.toContain('a-secret-cookie-value');
    expect(output).toContain(REDACTION_MARKER);
  });

  it('writes one record for a request, carrying the identifier, the method, the route, the status and the duration', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`);
    const requestId = response.headers.get('X-Request-Id');

    const records = await waitForRequestRecords(service, requestId ?? '', 1);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      requestId,
      method: 'GET',
      route: '/api/v1',
      statusCode: 200,
    });
    expect(records[0]?.durationMs).toBeGreaterThanOrEqual(0);
  });
});
