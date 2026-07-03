import { toAccountResponse } from '../../src/capabilities/auth/accounts/account-response';
import type { RegisteredAccount } from '../../src/capabilities/auth/accounts/registered-account';

const account: RegisteredAccount = {
  id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  email: 'ada@example.com',
  createdAt: new Date('2026-10-25T09:12:03.118Z'),
};

describe('the account response', () => {
  it('carries the identifier, the address and the moment of creation', () => {
    expect(toAccountResponse(account)).toEqual({
      id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      email: 'ada@example.com',
      createdAt: '2026-10-25T09:12:03.118Z',
    });
  });

  it('carries exactly those three members', () => {
    expect(Object.keys(toAccountResponse(account)).sort()).toEqual(['createdAt', 'email', 'id']);
  });

  it('renders the moment of creation in millisecond precision', () => {
    expect(toAccountResponse(account).createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('carries no password material', () => {
    const response = JSON.stringify(toAccountResponse(account));

    expect(response).not.toContain('password');
    expect(response).not.toContain('hash');
  });
});
