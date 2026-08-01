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
  findByHash: jest.Mock;
  rotate: jest.Mock;
  revokeFamily: jest.Mock;
  revokeAllForOwner: jest.Mock;
  withdrawByHash: jest.Mock;
}

function stubsFor(): Stubs {
  const insert = jest.fn().mockResolvedValue(undefined);
  const findLiveByHash = jest.fn().mockResolvedValue(null);
  const findByHash = jest.fn().mockResolvedValue(null);
  const rotate = jest.fn().mockResolvedValue(null);
  const revokeFamily = jest.fn().mockResolvedValue(undefined);
  const revokeAllForOwner = jest.fn().mockResolvedValue(undefined);
  const withdrawByHash = jest.fn().mockResolvedValue(undefined);

  return {
    store: {
      insert,
      findLiveByHash,
      findByHash,
      rotate,
      revokeFamily,
      revokeAllForOwner,
      withdrawByHash,
    } as unknown as RefreshTokenRepository,
    insert,
    findLiveByHash,
    findByHash,
    rotate,
    revokeFamily,
    revokeAllForOwner,
    withdrawByHash,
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
    expect(stubs.insert.mock.calls[0]?.[3]).not.toBe(stubs.insert.mock.calls[1]?.[3]);
  });

  it('stores the hash of the token, its family and not the token', async () => {
    const stubs = stubsFor();

    const issued = await new RefreshTokenService(stubs.store, CONFIGURATION).issue(OWNER);

    expect(stubs.insert).toHaveBeenCalledTimes(1);
    const [ownerId, hash, expiresAt, familyId] = stubs.insert.mock.calls[0] as [string, string, Date, string];
    expect(ownerId).toBe(OWNER);
    expect(hash).not.toBe(issued.token);
    expect(hash).toHaveLength(64);
    expect(familyId).toEqual(expect.any(String));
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

  it('finds a token whatever its state, by its hash', async () => {
    const stubs = stubsFor();

    await new RefreshTokenService(stubs.store, CONFIGURATION).find('a-refresh-token');

    expect(stubs.findByHash.mock.calls[0]?.[0]).toHaveLength(64);
  });

  it('answers nothing for a token that was never issued', async () => {
    const stubs = stubsFor();

    const found = await new RefreshTokenService(stubs.store, CONFIGURATION).findLive('a-refresh-token');

    expect(found).toBeNull();
  });

  it('rotates a presented token into the same family', async () => {
    const stubs = stubsFor();
    const presented = {
      id: 'a-row',
      ownerId: OWNER,
      tokenHash: 'a-hash',
      familyId: 'a-family',
      replacedBy: null,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
      revokedAt: null,
      createdAt: new Date(),
    };
    stubs.rotate.mockResolvedValue({ ...presented, id: 'a-new-row', familyId: 'a-family' });

    const rotated = await new RefreshTokenService(stubs.store, CONFIGURATION).rotate(presented);

    expect(rotated?.token).toEqual(expect.any(String));
    expect(rotated?.expiresIn).toBe(LIFETIME);
    expect(stubs.rotate.mock.calls[0]?.[0]).toBe(presented);
  });

  it('answers nothing when the presented token lost the rotation race', async () => {
    const stubs = stubsFor();
    const presented = {
      id: 'a-row',
      ownerId: OWNER,
      tokenHash: 'a-hash',
      familyId: 'a-family',
      replacedBy: null,
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
      revokedAt: null,
      createdAt: new Date(),
    };

    expect(await new RefreshTokenService(stubs.store, CONFIGURATION).rotate(presented)).toBeNull();
  });

  it('revokes a family and every token of an account', async () => {
    const stubs = stubsFor();
    const service = new RefreshTokenService(stubs.store, CONFIGURATION);

    await service.revokeFamily('a-family');
    await service.revokeAll(OWNER);

    expect(stubs.revokeFamily.mock.calls[0]?.[0]).toBe('a-family');
    expect(stubs.revokeAllForOwner.mock.calls[0]?.[0]).toBe(OWNER);
  });
});
