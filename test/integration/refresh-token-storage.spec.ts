import { CommandBus } from '@nestjs/cqrs';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { hashRefreshToken, newRefreshToken } from '../../src/capabilities/auth/tokens/refresh-token';
import { RefreshTokenRepository } from '../../src/capabilities/auth/tokens/refresh-token.repository';
import { createApplication } from '../support/application';

const PASSWORD = 'a-long-enough-password';

describe('the refresh token store', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let dataSource: DataSource;
  let store: RefreshTokenRepository;

  beforeAll(async () => {
    app = await createApplication();
    commandBus = app.get(CommandBus);
    dataSource = app.get(DataSource);
    store = app.get(RefreshTokenRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  it('stores the hash of the token and not the token itself', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('ada@example.com', PASSWORD));
    const token = newRefreshToken();
    const hash = hashRefreshToken(token);

    await store.insert(account.id, hash, new Date(Date.now() + 60_000));

    const rows = await dataSource.query<{ token_hash: string }[]>(
      'SELECT token_hash FROM refresh_tokens WHERE owner_id = $1',
      [account.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.token_hash).toBe(hash);
    expect(rows[0]?.token_hash).not.toBe(token);
  });

  it('finds a live token by its hash', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('grace@example.com', PASSWORD));
    const hash = hashRefreshToken(newRefreshToken());
    await store.insert(account.id, hash, new Date(Date.now() + 60_000));

    const found = await store.findLiveByHash(hash, new Date());

    expect(found?.ownerId).toBe(account.id);
    expect(found?.tokenHash).toBe(hash);
    expect(found?.revokedAt).toBeNull();
  });

  it('does not find a token that has expired', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('linus@example.com', PASSWORD));
    const hash = hashRefreshToken(newRefreshToken());
    await store.insert(account.id, hash, new Date(Date.now() - 60_000));

    const found = await store.findLiveByHash(hash, new Date());

    expect(found).toBeNull();
  });

  it('does not find a token that was never issued', async () => {
    const found = await store.findLiveByHash(hashRefreshToken(newRefreshToken()), new Date());

    expect(found).toBeNull();
  });

  it('withdraws a live token so that it is not found any more', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('mary@example.com', PASSWORD));
    const hash = hashRefreshToken(newRefreshToken());
    await store.insert(account.id, hash, new Date(Date.now() + 60_000));

    await store.withdrawByHash(hash, new Date());

    expect(await store.findLiveByHash(hash, new Date())).toBeNull();

    const rows = await dataSource.query<{ revoked_at: Date | null }[]>(
      'SELECT revoked_at FROM refresh_tokens WHERE token_hash = $1',
      [hash],
    );
    expect(rows[0]?.revoked_at).toBeInstanceOf(Date);
  });

  it('leaves a token that was already withdrawn as it was', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('alan@example.com', PASSWORD));
    const hash = hashRefreshToken(newRefreshToken());
    await store.insert(account.id, hash, new Date(Date.now() + 60_000));

    const first = new Date('2026-10-30T09:12:03.118Z');
    await store.withdrawByHash(hash, first);
    await store.withdrawByHash(hash, new Date('2026-11-01T09:12:03.118Z'));

    const rows = await dataSource.query<{ revoked_at: Date | null }[]>(
      'SELECT revoked_at FROM refresh_tokens WHERE token_hash = $1',
      [hash],
    );
    expect(rows[0]?.revoked_at).toEqual(first);
  });

  it('rotates a token into the same family and records its replacement', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('ruth@example.com', PASSWORD));
    const firstHash = hashRefreshToken(newRefreshToken());
    const secondHash = hashRefreshToken(newRefreshToken());
    const first = await store.insert(account.id, firstHash, new Date(Date.now() + 60_000));
    const now = new Date();

    const second = await store.rotate(first, secondHash, new Date(Date.now() + 60_000), now);

    expect(second?.familyId).toBe(first.familyId);
    expect(second?.revokedAt).toBeNull();
    expect(await store.findLiveByHash(firstHash, new Date())).toBeNull();
    expect(await store.findLiveByHash(secondHash, new Date())).not.toBeNull();

    const spent = await store.findByHash(firstHash);
    expect(spent?.replacedBy).toBe(second?.id);
    expect(spent?.revokedAt).toEqual(now);
  });

  it('lets only one of two concurrent rotations spend the token', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('homer@example.com', PASSWORD));
    const first = await store.insert(account.id, hashRefreshToken(newRefreshToken()), new Date(Date.now() + 60_000));
    const now = new Date();

    const [left, right] = await Promise.all([
      store.rotate(first, hashRefreshToken(newRefreshToken()), new Date(Date.now() + 60_000), now),
      store.rotate(first, hashRefreshToken(newRefreshToken()), new Date(Date.now() + 60_000), now),
    ]);

    expect([left, right].filter((row) => row !== null)).toHaveLength(1);
  });

  it('revokes a family and every token of an account', async () => {
    const account = await commandBus.execute<{ id: string }>(new RegisterAccountCommand('jane@example.com', PASSWORD));
    const first = await store.insert(account.id, hashRefreshToken(newRefreshToken()), new Date(Date.now() + 60_000));
    const second = await store.insert(account.id, hashRefreshToken(newRefreshToken()), new Date(Date.now() + 60_000));
    const now = new Date();

    await store.revokeFamily(first.familyId, now);

    expect(await store.findLiveByHash(first.tokenHash, new Date())).toBeNull();
    expect(await store.findLiveByHash(second.tokenHash, new Date())).not.toBeNull();

    await store.revokeAllForOwner(account.id, now);

    expect(await store.findLiveByHash(second.tokenHash, new Date())).toBeNull();
  });
});
