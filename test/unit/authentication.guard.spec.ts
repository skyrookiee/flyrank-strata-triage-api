import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthenticationGuard } from '../../src/capabilities/auth/authentication/authentication.guard';
import { CALLER_IDENTITY } from '../../src/capabilities/service-runtime/caller/caller-identity';
import type { CallerIdentity } from '../../src/capabilities/service-runtime/caller/caller-identity';
import { PUBLIC_ROUTE_METADATA } from '../../src/capabilities/service-runtime/errors/public-route.decorator';
import { UnauthorizedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { Account } from '../../src/capabilities/auth/accounts/account.entity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';

const SECRET = 'a-signing-secret-that-is-long-enough';
const ACCOUNT: Account = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  passwordHash: 'scrypt$32768$8$3$c2FsdA==$a2V5',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
  updatedAt: new Date('2026-10-25T09:12:03.118Z'),
};

class PublicController {}

class ProtectedController {}

Reflect.defineMetadata(PUBLIC_ROUTE_METADATA, true, PublicController);

function openHandler(): void {}

Reflect.defineMetadata(PUBLIC_ROUTE_METADATA, true, openHandler);

function closedHandler(): void {}

interface RequestLike {
  headers: Record<string, string | undefined>;
  [CALLER_IDENTITY]?: CallerIdentity;
}

function aContext(request: RequestLike, controller: object, handler: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => handler,
    getClass: () => controller,
  } as unknown as ExecutionContext;
}

function aTokenService(secret = SECRET): TokenService {
  const configuration = parseConfiguration({
    JWT_SECRET: secret,
    DATABASE_PASSWORD: 'a-database-password',
    AI_ENABLED: 'false',
  });

  return new TokenService(new JwtService({ secret, signOptions: { algorithm: 'HS256' } }), configuration);
}

function aRepository(account: Account | null): { repository: UserRepository; findById: jest.Mock } {
  const findById = jest.fn().mockResolvedValue(account);

  return { repository: { findById } as unknown as UserRepository, findById };
}

function aGuard(account: Account | null, secret = SECRET): { guard: AuthenticationGuard; findById: jest.Mock } {
  const { repository, findById } = aRepository(account);

  return { guard: new AuthenticationGuard(new Reflector(), aTokenService(secret), repository), findById };
}

function aRequest(authorization?: string): RequestLike {
  return { headers: { authorization } };
}

async function refusalOf(guard: AuthenticationGuard, request: RequestLike): Promise<Error> {
  try {
    await guard.canActivate(aContext(request, ProtectedController, closedHandler));
  } catch (error) {
    return error as Error;
  }
  throw new Error('the guard allowed the request but a refusal was expected');
}

describe('the authentication guard', () => {
  it('lets a public route through without reading the credential', async () => {
    const { guard, findById } = aGuard(ACCOUNT);

    const allowed = await guard.canActivate(aContext(aRequest(), PublicController, openHandler));

    expect(allowed).toBe(true);
    expect(findById).not.toHaveBeenCalled();
  });

  it('lets a public controller through without reading the credential', async () => {
    const { guard, findById } = aGuard(ACCOUNT);

    const allowed = await guard.canActivate(aContext(aRequest(), PublicController, closedHandler));

    expect(allowed).toBe(true);
    expect(findById).not.toHaveBeenCalled();
  });

  it('refuses a request with no credential', async () => {
    const { guard, findById } = aGuard(ACCOUNT);

    const failure = await refusalOf(guard, aRequest());

    expect(failure).toBeInstanceOf(UnauthorizedError);
    expect(findById).not.toHaveBeenCalled();
  });

  it('refuses a credential that does not use the bearer scheme', async () => {
    const { guard } = aGuard(ACCOUNT);

    expect(await refusalOf(guard, aRequest('Basic dXNlcjpwYXNz'))).toBeInstanceOf(UnauthorizedError);
  });

  it('refuses a bearer credential whose value is not a token', async () => {
    const { guard } = aGuard(ACCOUNT);

    expect(await refusalOf(guard, aRequest('Bearer not-a-jwt'))).toBeInstanceOf(UnauthorizedError);
  });

  it('refuses a token signed with another secret', async () => {
    const { guard } = aGuard(ACCOUNT);
    const foreign = aTokenService('another-signing-secret-that-is-long-enough').issue({
      id: ACCOUNT.id,
      email: ACCOUNT.email,
    });

    expect(await refusalOf(guard, aRequest(`Bearer ${foreign.accessToken}`))).toBeInstanceOf(UnauthorizedError);
  });

  it('refuses an expired token', async () => {
    const { guard } = aGuard(ACCOUNT);
    const expired = new JwtService({ secret: SECRET }).sign(
      { sub: ACCOUNT.id, email: ACCOUNT.email },
      { algorithm: 'HS256', expiresIn: -60 },
    );

    expect(await refusalOf(guard, aRequest(`Bearer ${expired}`))).toBeInstanceOf(UnauthorizedError);
  });

  it('refuses a token whose subject is not an identifier', async () => {
    const { guard } = aGuard(ACCOUNT);
    const malformed = new JwtService({ secret: SECRET }).sign(
      { sub: 'not-a-uuid', email: ACCOUNT.email },
      { algorithm: 'HS256', expiresIn: 900 },
    );

    expect(await refusalOf(guard, aRequest(`Bearer ${malformed}`))).toBeInstanceOf(UnauthorizedError);
  });

  it('refuses a token whose account does not exist', async () => {
    const { guard } = aGuard(null);
    const token = aTokenService().issue({ id: ACCOUNT.id, email: ACCOUNT.email });

    expect(await refusalOf(guard, aRequest(`Bearer ${token.accessToken}`))).toBeInstanceOf(UnauthorizedError);
  });

  it('attaches the resolved identity and allows the request', async () => {
    const { guard } = aGuard(ACCOUNT);
    const token = aTokenService().issue({ id: ACCOUNT.id, email: ACCOUNT.email });
    const request = aRequest(`Bearer ${token.accessToken}`);

    const allowed = await guard.canActivate(aContext(request, ProtectedController, closedHandler));

    expect(allowed).toBe(true);
    expect(request[CALLER_IDENTITY]).toEqual({
      id: ACCOUNT.id,
      email: ACCOUNT.email,
      createdAt: ACCOUNT.createdAt,
    });
  });

  it('attaches no credential material', async () => {
    const { guard } = aGuard(ACCOUNT);
    const token = aTokenService().issue({ id: ACCOUNT.id, email: ACCOUNT.email });
    const request = aRequest(`Bearer ${token.accessToken}`);

    await guard.canActivate(aContext(request, ProtectedController, closedHandler));

    expect(JSON.stringify(request[CALLER_IDENTITY])).not.toContain('scrypt');
    expect(JSON.stringify(request[CALLER_IDENTITY])).not.toContain('password');
  });

  it('accepts the scheme in any case', async () => {
    const { guard } = aGuard(ACCOUNT);
    const token = aTokenService().issue({ id: ACCOUNT.id, email: ACCOUNT.email });

    const allowed = await guard.canActivate(
      aContext(aRequest(`bearer ${token.accessToken}`), ProtectedController, closedHandler),
    );

    expect(allowed).toBe(true);
  });

  it('lets a database failure propagate rather than reporting it as a credential failure', async () => {
    const { guard } = aGuard(ACCOUNT);
    const failure = new Error('the database could not be reached');
    (guard as unknown as { accounts: { findById: jest.Mock } }).accounts.findById = jest
      .fn()
      .mockRejectedValue(failure);
    const token = aTokenService().issue({ id: ACCOUNT.id, email: ACCOUNT.email });

    const refusal = await refusalOf(guard, aRequest(`Bearer ${token.accessToken}`));

    expect(refusal).toBe(failure);
    expect(refusal).not.toBeInstanceOf(UnauthorizedError);
  });

  it('refuses every credential failure with the same code and the same message', async () => {
    const failures: Error[] = [];

    for (const header of [undefined, 'Basic dXNlcjpwYXNz', 'Bearer not-a-jwt']) {
      const { guard } = aGuard(ACCOUNT);
      failures.push(await refusalOf(guard, aRequest(header)));
    }

    const foreign = aTokenService('another-signing-secret-that-is-long-enough').issue({
      id: ACCOUNT.id,
      email: ACCOUNT.email,
    });
    failures.push(await refusalOf(aGuard(ACCOUNT).guard, aRequest(`Bearer ${foreign.accessToken}`)));

    for (const failure of failures) {
      expect(failure).toBeInstanceOf(UnauthorizedError);
      expect((failure as UnauthorizedError).code).toBe('unauthorized');
      expect(failure.message).toBe('Authentication is required.');
    }
  });
});
