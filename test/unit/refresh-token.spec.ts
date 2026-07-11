import {
  hashRefreshToken,
  newRefreshToken,
  REFRESH_TOKEN_BYTES,
} from '../../src/capabilities/auth/tokens/refresh-token';

describe('the refresh token', () => {
  it('is a different token every time', () => {
    const first = newRefreshToken();
    const second = newRefreshToken();

    expect(first).not.toBe(second);
  });

  it('carries enough bytes that it cannot be guessed', () => {
    const token = newRefreshToken();

    expect(REFRESH_TOKEN_BYTES).toBeGreaterThanOrEqual(32);
    expect(token.length).toBeGreaterThanOrEqual(40);
  });

  it('carries no structure a reader could use', () => {
    const token = newRefreshToken();

    expect(token).not.toMatch(/[.\s]/);
  });

  it('is hashed into the same hash every time it is hashed', () => {
    const token = newRefreshToken();

    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
  });

  it('is hashed into a different hash from another token', () => {
    expect(hashRefreshToken(newRefreshToken())).not.toBe(hashRefreshToken(newRefreshToken()));
  });

  it('is not the hash that stands in for it', () => {
    const token = newRefreshToken();

    expect(hashRefreshToken(token)).not.toBe(token);
    expect(hashRefreshToken(token)).not.toContain(token);
  });
});
