import pino from 'pino';
import type { NextFunction, Response } from 'express';
import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import {
  CREDENTIAL_MEMBERS,
  HEADER_REDACTION_PATHS,
  PROVIDER_REDACTION_PATHS,
  REDACTION_MARKER,
  REDACTION_PATHS,
  buildLoggerOptions,
} from '../../src/capabilities/service-runtime/logging/logging-options';
import { RequestIdentifierMiddleware } from '../../src/capabilities/service-runtime/logging/request-identifier.middleware';
import type { IdentifiedRequest } from '../../src/capabilities/service-runtime/logging/request-identifier.middleware';
import { RequestLoggingMiddleware } from '../../src/capabilities/service-runtime/logging/request-logging.middleware';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

const configuration = parseConfiguration({
  JWT_SECRET: 'a-signing-secret-that-is-long-enough',
  DATABASE_PASSWORD: 'a-database-password',
  AI_ENABLED: 'false',
});

function captureLogger(): { lines: string[]; logger: pino.Logger } {
  const lines: string[] = [];
  const logger = pino(buildLoggerOptions(configuration), {
    write: (line: string) => {
      lines.push(line);
    },
  });
  return { lines, logger };
}

describe('the redaction path list', () => {
  it('covers every header and provider path the contract names', () => {
    expect([...HEADER_REDACTION_PATHS]).toEqual([
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'request.headers.authorization',
      'request.headers.cookie',
      'headers.authorization',
      'headers.cookie',
    ]);
    expect([...PROVIDER_REDACTION_PATHS]).toEqual(['provider.request.body', 'provider.response.body']);
  });

  it('covers every credential-shaped member the contract names', () => {
    expect([...CREDENTIAL_MEMBERS]).toEqual([
      'password',
      'passwordHash',
      'password_hash',
      'apiKey',
      'api_key',
      'authorization',
      'messages',
      'choices',
    ]);
  });

  it('covers each credential-shaped member at the top level and at every level below it', () => {
    for (const member of CREDENTIAL_MEMBERS) {
      expect(REDACTION_PATHS).toContain(member);
      expect(REDACTION_PATHS).toContain(`*.${member}`);
      expect(REDACTION_PATHS).toContain(`*.*.${member}`);
    }
  });
});

describe('the logger', () => {
  it('replaces the value of a member named password and keeps the rest of the object', () => {
    const { lines, logger } = captureLogger();

    logger.info({ password: 'a-secret-value', name: 'kept' });

    const record = lines.join('');
    expect(record).toContain(REDACTION_MARKER);
    expect(record).not.toContain('a-secret-value');
    expect(record).toContain('kept');
  });

  it('replaces a nested apiKey member two levels down', () => {
    const { lines, logger } = captureLogger();

    logger.info({ provider: { credentials: { apiKey: 'a-nested-secret' } } });

    const record = lines.join('');
    expect(record).toContain(REDACTION_MARKER);
    expect(record).not.toContain('a-nested-secret');
  });

  it('replaces the authorization header of a request-shaped object', () => {
    const { lines, logger } = captureLogger();

    logger.info({ request: { headers: { authorization: 'Bearer a-bearer-token' } } });

    const record = lines.join('');
    expect(record).toContain(REDACTION_MARKER);
    expect(record).not.toContain('a-bearer-token');
  });

  it('replaces the cookie header of a request-shaped object', () => {
    const { lines, logger } = captureLogger();

    logger.info({ request: { headers: { cookie: 'session=a-cookie-value' } } });

    const record = lines.join('');
    expect(record).toContain(REDACTION_MARKER);
    expect(record).not.toContain('a-cookie-value');
  });

  it('replaces the set-cookie response header', () => {
    const { lines, logger } = captureLogger();

    logger.info({ res: { headers: { 'set-cookie': 'session=a-session-value' } } });

    const record = lines.join('');
    expect(record).toContain(REDACTION_MARKER);
    expect(record).not.toContain('a-session-value');
  });

  it('replaces a provider payload that carries a messages member', () => {
    const { lines, logger } = captureLogger();

    logger.info({ provider: { request: { body: { messages: [{ content: 'the provider text' }] } } } });

    const record = lines.join('');
    expect(record).toContain(REDACTION_MARKER);
    expect(record).not.toContain('the provider text');
  });
});

describe('the request identifier middleware', () => {
  function invoke(headers: Record<string, string>): {
    request: IdentifiedRequest;
    responseHeaders: Record<string, string>;
  } {
    const request = { headers } as unknown as IdentifiedRequest;
    const responseHeaders: Record<string, string> = {};
    const response = {
      setHeader: (name: string, value: string) => {
        responseHeaders[name] = value;
      },
    } as unknown as Response;
    const next: NextFunction = jest.fn();

    new RequestIdentifierMiddleware().use(request, response, next);

    return { request, responseHeaders };
  }

  it('generates an identifier when the request carries none', () => {
    const { request, responseHeaders } = invoke({});

    expect(request.requestId).toMatch(/^req_[0-9A-Z]{26}$/);
    expect(responseHeaders['X-Request-Id']).toBe(request.requestId);
  });

  it('honours a caller-supplied identifier', () => {
    const { request, responseHeaders } = invoke({ 'x-request-id': 'abc-123' });

    expect(request.requestId).toBe('abc-123');
    expect(responseHeaders['X-Request-Id']).toBe('abc-123');
  });

  it('discards a supplied identifier that contains spaces', () => {
    const { request } = invoke({ 'x-request-id': 'bad value with spaces' });

    expect(request.requestId).toMatch(/^req_[0-9A-Z]{26}$/);
  });

  it('discards a supplied identifier that is longer than the pattern allows', () => {
    const { request } = invoke({ 'x-request-id': 'a'.repeat(129) });

    expect(request.requestId).toMatch(/^req_[0-9A-Z]{26}$/);
  });

  it('honours a supplied identifier of forty valid characters', () => {
    const supplied = 'aB3.dE4:fG5_hI6-jK7lM8nO9pQ0rS1tU2vW3xY4zA5bC6';

    const { request, responseHeaders } = invoke({ 'x-request-id': supplied });

    expect(request.requestId).toBe(supplied);
    expect(responseHeaders['X-Request-Id']).toBe(supplied);
  });

  it('gives two requests different identifiers', () => {
    const first = invoke({}).request.requestId;
    const second = invoke({}).request.requestId;

    expect(first).not.toBe(second);
  });
});

describe('the request logging middleware', () => {
  function invoke(request: IdentifiedRequest, statusCode: number): { records: unknown[] } {
    const records: unknown[] = [];
    const listeners: Record<string, () => void> = {};
    const response = {
      statusCode,
      on: (event: string, listener: () => void) => {
        listeners[event] = listener;
      },
    } as unknown as Response;
    const logger = {
      info: (record: unknown) => {
        records.push(record);
      },
    };
    const middleware = new RequestLoggingMiddleware(logger as never, new MetricsService());

    middleware.use(request, response, jest.fn());
    listeners['finish']?.();

    return { records };
  }

  it('writes exactly one record when the response finishes', () => {
    const { records } = invoke({ headers: {}, method: 'GET', requestId: 'req_one' }, 201);

    expect(records).toHaveLength(1);
  });

  it('carries the request identifier, the method, the route, the status and the duration', () => {
    const { records } = invoke(
      { baseUrl: '/api/v1', headers: {}, method: 'GET', requestId: 'req_one', route: { path: '' }, url: '/api/v1' },
      201,
    );

    expect(records[0]).toMatchObject({
      requestId: 'req_one',
      method: 'GET',
      route: '/api/v1',
      statusCode: 201,
    });
    expect((records[0] as { durationMs: number }).durationMs).toBeGreaterThanOrEqual(0);
  });

  it('records the route template rather than the concrete parameter value', () => {
    const { records } = invoke(
      {
        headers: {},
        method: 'GET',
        requestId: 'req_one',
        url: '/api/v1/tasks/1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
        route: { path: '/api/v1/tasks/:id' },
      },
      200,
    );

    expect((records[0] as { route: string }).route).toBe('/api/v1/tasks/{id}');
    expect(JSON.stringify(records[0])).not.toContain('1f0c9d2e');
  });

  it('records the request path when no route matched', () => {
    const { records } = invoke(
      {
        headers: {},
        method: 'GET',
        originalUrl: '/api/v1/does-not-exist?ignored=1',
        requestId: 'req_one',
        route: { path: '/api/v1/{*path}' },
      },
      404,
    );

    expect((records[0] as { route: string }).route).toBe('unmatched');
  });
});
