import type { DataSource } from 'typeorm';
import { RefreshTokenRepository } from '../../src/capabilities/auth/tokens/refresh-token.repository';

const ROW = {
  id: '1f8a5c2e-0d3b-4a7f-9c11-6e2b8d4f0a55',
  owner_id: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  token_hash: 'a-hash',
  family_id: '2a8a5c2e-0d3b-4a7f-9c11-6e2b8d4f0a66',
  replaced_by: null,
  expires_at: new Date('2026-11-06T09:12:03.118Z'),
  revoked_at: null,
  created_at: new Date('2026-10-30T09:12:03.118Z'),
};

describe('the refresh token repository', () => {
  it('writes a token with a family of its own when the caller names none', async () => {
    const query = jest.fn().mockResolvedValue([ROW]);
    const repository = new RefreshTokenRepository({ query } as unknown as DataSource);

    const row = await repository.insert(ROW.owner_id, 'a-hash', ROW.expires_at);

    expect(row.id).toBe(ROW.id);
    expect(row.familyId).toBe(ROW.family_id);
    const parameters = query.mock.calls[0]?.[1] as unknown[];
    expect(parameters[3]).toEqual(expect.any(String));
  });

  it('refuses an insert the database did not answer', async () => {
    const repository = new RefreshTokenRepository({ query: jest.fn().mockResolvedValue([]) } as unknown as DataSource);

    await expect(repository.insert(ROW.owner_id, 'a-hash', ROW.expires_at)).rejects.toThrow('no row');
  });
});
