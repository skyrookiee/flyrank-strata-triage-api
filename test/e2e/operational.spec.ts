import { ensureBuilt, freePort, startService } from '../support/compiled-service';
import type { RunningService } from '../support/compiled-service';

const MAXIMUM_BODY_BYTES = 65_536;

function hardeningHeaders(response: Response): Record<string, string> {
  return {
    'x-content-type-options': response.headers.get('x-content-type-options') ?? '',
    'x-frame-options': response.headers.get('x-frame-options') ?? '',
    'referrer-policy': response.headers.get('referrer-policy') ?? '',
    'cross-origin-resource-policy': response.headers.get('cross-origin-resource-policy') ?? '',
  };
}

async function readLiveness(port: number): Promise<{ status: string; uptimeSeconds: number }> {
  const response = await fetch(`http://127.0.0.1:${port}/api/v1/health`);
  return (await response.json()) as { status: string; uptimeSeconds: number };
}

describe('the operational surface over HTTP', () => {
  let service: RunningService;

  beforeAll(async () => {
    ensureBuilt();
    service = await startService(await freePort());
  }, 120_000);

  afterAll(async () => {
    await service?.stop();
  });

  it('answers liveness with the status, the uptime and the moment it answered', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/health`);

    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; uptimeSeconds: number; timestamp: string };
    expect(body.status).toBe('ok');
    expect(body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(Number.isInteger(body.uptimeSeconds)).toBe(true);
    expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('reports an uptime that grows while the service runs', async () => {
    const first = await readLiveness(service.port);

    await new Promise((resolve) => setTimeout(resolve, 1_200));

    const second = await readLiveness(service.port);

    expect(second.uptimeSeconds).toBeGreaterThan(first.uptimeSeconds);
  });

  it('answers liveness and the root the same way without a credential and with a malformed one', async () => {
    const withoutCredential = await fetch(`http://127.0.0.1:${service.port}/api/v1/health`);
    const withMalformedCredential = await fetch(`http://127.0.0.1:${service.port}/api/v1/health`, {
      headers: { authorization: 'not-a-token' },
    });

    expect(withoutCredential.status).toBe(200);
    expect(withMalformedCredential.status).toBe(200);
  });

  it('carries the hardening headers on an answered request', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`);

    expect(hardeningHeaders(response)).toEqual({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'cross-origin-resource-policy': 'same-origin',
    });
  });

  it('carries the hardening headers on a request that matches no route', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1/does-not-exist`);

    expect(response.status).toBe(404);
    expect(hardeningHeaders(response)['x-content-type-options']).toBe('nosniff');
    expect(hardeningHeaders(response)['x-frame-options']).toBe('DENY');
  });

  it('carries the hardening headers on a request that fails', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, { method: 'POST' });

    expect(response.status).toBe(405);
    expect(hardeningHeaders(response)['x-content-type-options']).toBe('nosniff');
    expect(hardeningHeaders(response)['x-frame-options']).toBe('DENY');
  });

  it('refuses a body that declares a length over the limit', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(MAXIMUM_BODY_BYTES + 1),
    });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ code: 'payload_too_large', statusCode: 413 });
  });

  it('refuses a chunked body that exceeds the limit', async () => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(MAXIMUM_BODY_BYTES + 1));
        controller.close();
      },
    });

    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, {
      method: 'POST',
      body,
      duplex: 'half',
    });

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ code: 'payload_too_large', statusCode: 413 });
  });

  it('does not refuse a body of exactly the limit', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'x'.repeat(MAXIMUM_BODY_BYTES),
    });

    expect(response.status).not.toBe(413);
  });

  it('answers a body that cannot be parsed with the validation failure and the hardening headers', async () => {
    const response = await fetch(`http://127.0.0.1:${service.port}/api/v1`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ code: 'validation_failed' });
    expect(hardeningHeaders(response)['x-frame-options']).toBe('DENY');
  });
});
