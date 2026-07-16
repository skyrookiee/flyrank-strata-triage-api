import { CurrentAccountHandler } from '../../src/capabilities/auth/authentication/current-account.handler';
import { CurrentAccountQuery } from '../../src/capabilities/auth/authentication/current-account.query';
import type { AccountIdentity } from '../../src/capabilities/auth/accounts/account-identity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { UnauthorizedError } from '../../src/capabilities/service-runtime/errors/service-error';

const IDENTITY: AccountIdentity = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
};

function aRepository(identity: AccountIdentity | null): { repository: UserRepository; findIdentityById: jest.Mock } {
  const findIdentityById = jest.fn().mockResolvedValue(identity);

  return { repository: { findIdentityById } as unknown as UserRepository, findIdentityById };
}

describe('the current-account handler', () => {
  it('answers with the identifier, the address and the creation timestamp of the account', async () => {
    const { repository } = aRepository(IDENTITY);

    const answer = await new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(IDENTITY.id));

    expect(answer).toEqual({ id: IDENTITY.id, email: IDENTITY.email, createdAt: IDENTITY.createdAt });
  });

  it('carries no credential material', async () => {
    const { repository } = aRepository(IDENTITY);

    const answer = await new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(IDENTITY.id));

    expect(Object.keys(answer).sort()).toEqual(['createdAt', 'email', 'id']);
    expect(JSON.stringify(answer)).not.toContain('scrypt');
  });

  it('looks the account up by the identifier the query carries', async () => {
    const { repository, findIdentityById } = aRepository(IDENTITY);

    await new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(IDENTITY.id));

    expect(findIdentityById).toHaveBeenCalledWith(IDENTITY.id);
  });

  it('refuses an identifier that names no account', async () => {
    const { repository } = aRepository(null);

    await expect(
      new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(IDENTITY.id)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
