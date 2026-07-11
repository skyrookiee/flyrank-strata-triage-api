import { LogoutHandler } from '../../src/capabilities/auth/logout/logout.handler';
import { LogoutCommand } from '../../src/capabilities/auth/logout/logout.command';
import type { RefreshTokenService } from '../../src/capabilities/auth/tokens/refresh-token.service';

interface Stubs {
  refreshTokens: RefreshTokenService;
  withdraw: jest.Mock;
}

function stubsFor(): Stubs {
  const withdraw = jest.fn().mockResolvedValue(undefined);

  return { refreshTokens: { withdraw } as unknown as RefreshTokenService, withdraw };
}

describe('the logout handler', () => {
  it('withdraws the token the caller presented', async () => {
    const stubs = stubsFor();

    await new LogoutHandler(stubs.refreshTokens).execute(new LogoutCommand('a-refresh-token'));

    expect(stubs.withdraw).toHaveBeenCalledTimes(1);
    expect(stubs.withdraw).toHaveBeenCalledWith('a-refresh-token');
  });

  it('answers with nothing', async () => {
    const stubs = stubsFor();

    const answer = await new LogoutHandler(stubs.refreshTokens).execute(new LogoutCommand('a-refresh-token'));

    expect(answer).toBeUndefined();
  });

  it('answers the same way for a token that was never issued', async () => {
    const stubs = stubsFor();

    const answer = await new LogoutHandler(stubs.refreshTokens).execute(
      new LogoutCommand('a-refresh-token-that-was-never-issued'),
    );

    expect(answer).toBeUndefined();
    expect(stubs.withdraw).toHaveBeenCalledTimes(1);
  });

  it('does not refuse a token that was already withdrawn', async () => {
    const stubs = stubsFor();

    await expect(
      new LogoutHandler(stubs.refreshTokens).execute(new LogoutCommand('a-refresh-token')),
    ).resolves.toBeUndefined();
  });
});
