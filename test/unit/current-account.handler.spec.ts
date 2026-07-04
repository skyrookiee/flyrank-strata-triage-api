import { CurrentAccountHandler } from '../../src/capabilities/auth/authentication/current-account.handler';
import { CurrentAccountQuery } from '../../src/capabilities/auth/authentication/current-account.query';
import type { Account } from '../../src/capabilities/auth/accounts/account.entity';
import type { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { UnauthorizedError } from '../../src/capabilities/service-runtime/errors/service-error';

const ACCOUNT: Account = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  passwordHash: 'scrypt$32768$8$3$c2FsdA==$a2V5',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
  updatedAt: new Date('2026-10-25T09:12:03.118Z'),
};

function aRepository(account: Account | null): { repository: UserRepository; findById: jest.Mock } {
  const findById = jest.fn().mockResolvedValue(account);

  return { repository: { findById } as unknown as UserRepository, findById };
}

describe('the current-account handler', () => {
  it('answers with the identifier, the address and the creation timestamp of the account', async () => {
    const { repository } = aRepository(ACCOUNT);

    const answer = await new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(ACCOUNT.id));

    expect(answer).toEqual({ id: ACCOUNT.id, email: ACCOUNT.email, createdAt: ACCOUNT.createdAt });
  });

  it('carries no credential material', async () => {
    const { repository } = aRepository(ACCOUNT);

    const answer = await new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(ACCOUNT.id));

    expect(Object.keys(answer).sort()).toEqual(['createdAt', 'email', 'id']);
    expect(JSON.stringify(answer)).not.toContain('scrypt');
  });

  it('looks the account up by the identifier the query carries', async () => {
    const { repository, findById } = aRepository(ACCOUNT);

    await new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(ACCOUNT.id));

    expect(findById).toHaveBeenCalledWith(ACCOUNT.id);
  });

  it('refuses an identifier that names no account', async () => {
    const { repository } = aRepository(null);

    await expect(
      new CurrentAccountHandler(repository).execute(new CurrentAccountQuery(ACCOUNT.id)),
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });
});
