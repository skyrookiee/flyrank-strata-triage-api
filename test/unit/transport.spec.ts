import { Readable } from 'node:stream';
import type { RequestHandler, Response } from 'express';
import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { ERROR_CATALOGUE } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import { mapException } from '../../src/capabilities/service-runtime/errors/global-exception.filter';
import { PayloadTooLargeError } from '../../src/capabilities/service-runtime/errors/service-error';
import { RouteCatalog } from '../../src/capabilities/service-runtime/route-catalog';
import { buildBodyParsers } from '../../src/capabilities/service-runtime/transport/body-parser';
import { BodySizeMiddleware } from '../../src/capabilities/service-runtime/transport/body-size.middleware';
import { HardeningHeadersMiddleware } from '../../src/capabilities/service-runtime/transport/hardening-headers.middleware';

const configuration = parseConfiguration({
  JWT_SECRET: 'a-signing-secret-that-is-long-enough',
  DATABASE_PASSWORD: 'a-database-password',
  AI_ENABLED: 'false',
  MAX_REQUEST_BODY_BYTES: '100',
});

interface ResponseDouble {
  status: jest.Mock;
  json: jest.Mock;
  setHeader: jest.Mock;
}

function responseDouble(): ResponseDouble {
  const response: ResponseDouble = { status: jest.fn(), json: jest.fn(), setHeader: jest.fn() };
  response.status.mockReturnValue(response);
  return response;
}

function bodyRequest(headers: Record<string, string>) {
  const listeners: Record<string, (chunk: Buffer) => void> = {};

  return {
    headers,
    on: jest.fn((event: string, listener: (chunk: Buffer) => void) => {
      listeners[event] = listener;
    }),
    arrive: (size: number): void => {
      listeners['data']?.(Buffer.alloc(size));
    },
  };
}

type ReaderRequest = Readable & { headers: Record<string, string>; body?: unknown };

function readerRequest(size: number, contentType?: string): ReaderRequest {
  const request = Readable.from([Buffer.alloc(size)]) as ReaderRequest;
  request.headers =
    contentType === undefined
      ? { 'content-length': String(size) }
      : { 'content-type': contentType, 'content-length': String(size) };
  return request;
}

function runReaders(parsers: RequestHandler[], request: ReaderRequest): Promise<unknown> {
  return new Promise((resolve) => {
    const run = (index: number): void => {
      parsers[index]?.(request as never, {} as never, (error?: unknown) => {
        if (error !== undefined) {
          resolve(error);
          return;
        }
        if (index + 1 < parsers.length) {
          run(index + 1);
          return;
        }
        resolve(undefined);
      });
    };
    run(0);
  });
}

describe('the hardening headers', () => {
  it('sets the four hardening headers before the next handler runs', () => {
    const headers: Record<string, string> = {};
    const response = {
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    } as unknown as Response;
    const next = jest.fn();

    new HardeningHeadersMiddleware().use({}, response, next);

    expect(headers).toEqual({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': expect.stringContaining("default-src 'self'"),
    });
    expect(next).toHaveBeenCalled();
  });
});

describe('the bound on the body', () => {
  it('refuses a body that declares a length over the limit, without reading it', () => {
    const middleware = new BodySizeMiddleware(configuration);
    const request = bodyRequest({ 'content-length': '101' });
    const next = jest.fn();

    expect(() => middleware.use(request as never, responseDouble() as never, next)).toThrow(PayloadTooLargeError);
    expect(request.on).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('answers the refusal with 413 and the code payload_too_large', () => {
    const middleware = new BodySizeMiddleware(configuration);
    const request = bodyRequest({ 'content-length': '101' });

    let thrown: unknown;
    try {
      middleware.use(request as never, responseDouble() as never, jest.fn());
    } catch (error) {
      thrown = error;
    }

    const failure = mapException(thrown, request, new RouteCatalog());
    expect(failure.code).toBe('payload_too_large');
    expect(ERROR_CATALOGUE.payload_too_large.status).toBe(413);
  });

  it('lets a body of exactly the limit through', () => {
    const middleware = new BodySizeMiddleware(configuration);
    const request = bodyRequest({ 'content-length': '100' });
    const next = jest.fn();

    middleware.use(request as never, responseDouble() as never, next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it('leaves a body that declares no length to the transport readers', () => {
    const middleware = new BodySizeMiddleware(configuration);
    const request = bodyRequest({});
    const next = jest.fn();

    middleware.use(request as never, responseDouble() as never, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(request.on).not.toHaveBeenCalled();
  });
});

describe('the transport readers', () => {
  it('reads a body that stays within the limit', async () => {
    const request = readerRequest(100);

    await expect(runReaders(buildBodyParsers(configuration), request)).resolves.toBeUndefined();
    expect(request.body).toHaveLength(100);
  });

  it('refuses a body that passes the limit while it reads it', async () => {
    const request = readerRequest(101);

    const failure = await runReaders(buildBodyParsers(configuration), request);

    expect((failure as { status: number }).status).toBe(413);
  });

  it('reads a body that declares no length under the same limit', async () => {
    const request = readerRequest(101);
    request.headers = { 'transfer-encoding': 'chunked' };

    const failure = await runReaders(buildBodyParsers(configuration), request);

    expect((failure as { status: number }).status).toBe(413);
  });
});
