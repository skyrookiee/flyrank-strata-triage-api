import { JwtService } from '@nestjs/jwt';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { parseConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';

const SECRET = 'a-signing-secret-that-is-long-enough';
const ACCOUNT = { id: '7c9e6679-7425-40de-944b-e07fc1f90ae7', email: 'ada@example.com' };

function aTokenService(secret = SECRET, lifetime = 900): TokenService {
  const configuration = parseConfiguration({
    JWT_SECRET: secret,
    JWT_EXPIRES_IN_SECONDS: String(lifetime),
    DATABASE_PASSWORD: 'a-database-password',
    AI_ENABLED: 'false',
  });

  return new TokenService(new JwtService({ secret, signOptions: { algorithm: 'HS256' } }), configuration);
}

describe('the token service', () => {
  it('issues a token, its type and its lifetime', () => {
    const issued = aTokenService().issue(ACCOUNT);

    expect(typeof issued.accessToken).toBe('string');
    expect(issued.accessToken.split('.')).toHaveLength(3);
    expect(issued.tokenType).toBe('Bearer');
    expect(issued.expiresIn).toBe(900);
  });

  it('issues a token whose subject is the account identifier', () => {
    const claims = aTokenService().verify(aTokenService().issue(ACCOUNT).accessToken);

    expect(claims?.sub).toBe(ACCOUNT.id);
  });

  it('issues a token whose address claim is the normalised address', () => {
    const claims = aTokenService().verify(aTokenService().issue(ACCOUNT).accessToken);

    expect(claims?.email).toBe('ada@example.com');
  });

  it('issues a token that expires exactly one lifetime after it was issued', () => {
    const claims = aTokenService().verify(aTokenService().issue(ACCOUNT).accessToken);

    expect((claims?.exp ?? 0) - (claims?.iat ?? 0)).toBe(900);
  });

  it('issues a token that expires no later than the configured lifetime ahead', () => {
    const claims = aTokenService().verify(aTokenService().issue(ACCOUNT).accessToken);

    expect((claims?.exp ?? 0) - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(900);
  });

  it('honours a lifetime that is not the default', () => {
    const issued = aTokenService(SECRET, 60).issue(ACCOUNT);
    const claims = aTokenService(SECRET, 60).verify(issued.accessToken);

    expect(issued.expiresIn).toBe(60);
    expect((claims?.exp ?? 0) - (claims?.iat ?? 0)).toBe(60);
  });

  it('issues a token that carries no claim beyond the subject, the address and the time claims', () => {
    const claims = aTokenService().verify(aTokenService().issue(ACCOUNT).accessToken);

    expect(Object.keys(claims ?? {}).sort()).toEqual(['email', 'exp', 'iat', 'sub']);
  });

  it('verifies a token it issued', () => {
    const issued = aTokenService().issue(ACCOUNT);

    expect(aTokenService().verify(issued.accessToken)).not.toBeNull();
  });

  it('refuses a token signed with a different secret', () => {
    const issued = aTokenService('another-signing-secret-that-is-long-enough').issue(ACCOUNT);

    expect(aTokenService().verify(issued.accessToken)).toBeNull();
  });

  it('refuses a token whose algorithm is not HS256', () => {
    const foreign = new JwtService({ secret: SECRET, signOptions: { algorithm: 'HS384' } }).sign({
      sub: ACCOUNT.id,
      email: ACCOUNT.email,
    });

    expect(aTokenService().verify(foreign)).toBeNull();
  });

  it('refuses a string that is not a token at all', () => {
    expect(aTokenService().verify('not-a-token')).toBeNull();
  });
});
