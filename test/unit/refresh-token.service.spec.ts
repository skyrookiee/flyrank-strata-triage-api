import { RefreshTokenService } from '../../src/capabilities/auth/tokens/refresh-token.service';
import type { RefreshTokenRepository } from '../../src/capabilities/auth/tokens/refresh-token.repository';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const LIFETIME = 604_800;

const CONFIGURATION = {
  authentication: { refreshTokenExpiresInSeconds: LIFETIME },
} as unknown as ServiceConfiguration;

interface Stubs {
  store: RefreshTokenRepository;
  insert: jest.Mock;
  findLiveByHash: jest.Mock;
}

function stubsFor(): Stubs {
  const insert = jest.fn().mockResolvedValue(undefined);
  const findLiveByHash = jest.fn().mockResolvedValue(null);

  return {
    store: { insert, findLiveByHash } as unknown as RefreshTokenRepository,
    insert,
    findLiveByHash,
  };
}

describe('the refresh token service', () => {
  it('issues a token and says how long it lives', async () => {
    const stubs = stubsFor();

    const issued = await new RefreshTokenService(stubs.store, CONFIGURATION).issue(OWNER);

    expect(issued.token).toEqual(expect.any(String));
    expect(issued.expiresIn).toBe(LIFETIME);
  });

  it('issues a different token every time', async () => {
    const stubs = stubsFor();
    const service = new RefreshTokenService(stubs.store, CONFIGURATION);

    const first = await service.issue(OWNER);
    const second = await service.issue(OWNER);

    expect(first.token).not.toBe(second.token);
  });

  it('stores the hash of the token and not the token', async () => {
    const stubs = stubsFor();

    const issued = await new RefreshTokenService(stubs.store, CONFIGURATION).issue(OWNER);

    expect(stubs.insert).toHaveBeenCalledTimes(1);
    const [ownerId, hash, expiresAt] = stubs.insert.mock.calls[0] as [string, string, Date];
    expect(ownerId).toBe(OWNER);
    expect(hash).not.toBe(issued.token);
    expect(hash).toHaveLength(64);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('looks a token up by its hash', async () => {
    const stubs = stubsFor();

    await new RefreshTokenService(stubs.store, CONFIGURATION).findLive('a-refresh-token');

    expect(stubs.findLiveByHash).toHaveBeenCalledTimes(1);
    const [hash] = stubs.findLiveByHash.mock.calls[0] as [string];
    expect(hash).not.toBe('a-refresh-token');
    expect(hash).toHaveLength(64);
  });

  it('answers nothing for a token that was never issued', async () => {
    const stubs = stubsFor();

    const found = await new RefreshTokenService(stubs.store, CONFIGURATION).findLive('a-refresh-token');

    expect(found).toBeNull();
  });
});
