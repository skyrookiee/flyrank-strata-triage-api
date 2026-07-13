import * as crypto from 'node:crypto';
import {
  ALGORITHM,
  BLOCK_SIZE,
  COST,
  KEY_BYTES,
  MAX_MEMORY,
  PARALLELISATION,
  PasswordService,
  SALT_BYTES,
  dummyHash,
} from '../../src/capabilities/auth/password/password.service';

jest.mock('node:crypto', () => {
  const actual = jest.requireActual<typeof crypto>('node:crypto');
  const calls: unknown[][] = [];
  const comparisons: unknown[][] = [];

  return {
    ...actual,
    calls,
    comparisons,
    scrypt: (...arguments_: Parameters<typeof actual.scrypt>) => {
      calls.push(arguments_);
      return actual.scrypt(...arguments_);
    },
    timingSafeEqual: (...arguments_: Parameters<typeof actual.timingSafeEqual>) => {
      comparisons.push(arguments_);
      return actual.timingSafeEqual(...arguments_);
    },
  };
});

function derivationCount(): number {
  return (crypto as unknown as { calls: unknown[][] }).calls.length;
}

function comparisonCalls(): unknown[][] {
  return (crypto as unknown as { comparisons: unknown[][] }).comparisons;
}

const STORED_FORMAT = /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

function segmentsOf(stored: string): string[] {
  return stored.split('$');
}

describe('the password service', () => {
  const service = new PasswordService();

  it('hashes a password into the recorded six-segment format', async () => {
    const stored = await service.hash('a-long-enough-password');

    expect(stored).toMatch(STORED_FORMAT);
    const segments = segmentsOf(stored);
    expect(segments).toHaveLength(6);
    expect(segments[0]).toBe(ALGORITHM);
    expect(segments[1]).toBe(String(COST));
    expect(segments[2]).toBe(String(BLOCK_SIZE));
    expect(segments[3]).toBe(String(PARALLELISATION));
    expect(Buffer.from(segments[4] ?? '', 'base64')).toHaveLength(SALT_BYTES);
    expect(Buffer.from(segments[5] ?? '', 'base64')).toHaveLength(KEY_BYTES);
  });

  it('uses the recorded derivation parameters', () => {
    expect(COST).toBe(32768);
    expect(BLOCK_SIZE).toBe(8);
    expect(PARALLELISATION).toBe(3);
    expect(SALT_BYTES).toBe(16);
    expect(KEY_BYTES).toBe(64);
    expect(MAX_MEMORY).toBe(64 * 1024 * 1024);
  });

  it('hashes the same password twice into two different values', async () => {
    const first = await service.hash('the-same-password');
    const second = await service.hash('the-same-password');

    expect(first).not.toBe(second);
    expect(segmentsOf(first)[4]).not.toBe(segmentsOf(second)[4]);
  });

  it('verifies the password a hash was made from', async () => {
    const stored = await service.hash('the-right-password');

    await expect(service.verify('the-right-password', stored)).resolves.toBe(true);
  });

  it('rejects a different password', async () => {
    const stored = await service.hash('the-right-password');

    await expect(service.verify('the-wrong-password', stored)).resolves.toBe(false);
  });

  it("compares the derived key with the platform's constant-time comparison", async () => {
    const stored = await service.hash('the-right-password');
    const before = comparisonCalls().length;

    await expect(service.verify('the-right-password', stored)).resolves.toBe(true);

    const comparisons = comparisonCalls().slice(before);

    expect(comparisons).toHaveLength(1);
    expect(comparisons[0]?.[0]).toHaveLength(KEY_BYTES);
    expect(comparisons[0]?.[1]).toHaveLength(KEY_BYTES);
  });

  it('compares a rejected candidate with the same primitive', async () => {
    const stored = await service.hash('the-right-password');
    const before = comparisonCalls().length;

    await expect(service.verify('the-wrong-password', stored)).resolves.toBe(false);

    const comparisons = comparisonCalls().slice(before);

    expect(comparisons).toHaveLength(1);
    expect(comparisons[0]?.[0]).toHaveLength(KEY_BYTES);
    expect(comparisons[0]?.[1]).toHaveLength(KEY_BYTES);
  });

  it('carries no part of the password in the stored value', async () => {
    const stored = await service.hash('a-recognisable-password');

    expect(stored).not.toContain('a-recognisable-password');
    expect(segmentsOf(stored)[4]).not.toContain('a-recognisable-password');
  });

  it('hashes an empty password into a well-formed value', async () => {
    const stored = await service.hash('');

    expect(stored).toMatch(STORED_FORMAT);
  });

  it('reports a malformed stored value as not verified, without throwing', async () => {
    const malformed = ['not-a-hash', 'scrypt$1$2$3', 'bcrypt$32768$8$3$aa$bb', 'scrypt$32768$8$3$!!$bb'];

    for (const stored of malformed) {
      await expect(service.verify('any-password', stored)).resolves.toBe(false);
    }
  });

  it('reports a stored value whose key segment has the wrong length as not verified', async () => {
    const stored = `scrypt$32768$8$3$${Buffer.alloc(SALT_BYTES).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;

    await expect(service.verify('any-password', stored)).resolves.toBe(false);
  });

  it('reports a stored value whose salt segment has the wrong length as not verified', async () => {
    const stored = `scrypt$32768$8$3$${Buffer.alloc(8).toString('base64')}$${Buffer.alloc(KEY_BYTES).toString('base64')}`;

    await expect(service.verify('any-password', stored)).resolves.toBe(false);
  });

  it('reports a stored value whose parameters are not positive integers as not verified', async () => {
    for (const parameters of ['0', '-1', '1.5', 'abc']) {
      const stored = `scrypt$${parameters}$8$3$${Buffer.alloc(SALT_BYTES).toString('base64')}$${Buffer.alloc(KEY_BYTES).toString('base64')}`;

      await expect(service.verify('any-password', stored)).resolves.toBe(false);
    }
  });

  it('reports a stored value carrying an oversized cost parameter as not verified', async () => {
    const stored = `scrypt$999999$8$3$${Buffer.alloc(SALT_BYTES).toString('base64')}$${Buffer.alloc(KEY_BYTES).toString('base64')}`;

    await expect(service.verify('any-password', stored)).resolves.toBe(false);
  });

  it('refuses a stored value the platform cannot derive from, without asking the platform', async () => {
    const before = derivationCount();

    for (const cost of ['1', '32769']) {
      const stored = `scrypt$${cost}$8$3$${Buffer.alloc(SALT_BYTES).toString('base64')}$${Buffer.alloc(KEY_BYTES).toString('base64')}`;

      await expect(service.verify('any-password', stored)).resolves.toBe(false);
    }

    expect(derivationCount() - before).toBe(0);
  });

  it('verifies a hash made under different parameters, because the parameters travel with the value', async () => {
    const salt = crypto.randomBytes(SALT_BYTES);
    const key = await new Promise<Buffer>((resolve, reject) => {
      crypto.scrypt(
        Buffer.from('the-password', 'utf8'),
        salt,
        KEY_BYTES,
        { N: 1024, r: 8, p: 1, maxmem: MAX_MEMORY },
        (error, derived) => (error === null ? resolve(derived) : reject(error)),
      );
    });
    const stored = `scrypt$1024$8$1$${salt.toString('base64')}$${key.toString('base64')}`;

    await expect(service.verify('the-password', stored)).resolves.toBe(true);
  });

  it('derives exactly once when a candidate is rejected', async () => {
    const stored = await service.hash('the-right-password');
    const before = derivationCount();

    await expect(service.verify('the-wrong-password', stored)).resolves.toBe(false);
    expect(derivationCount() - before).toBe(1);
  });

  it('performs a derivation and resolves normally in the dummy path', async () => {
    const before = derivationCount();

    await expect(service.dummyVerify('a-candidate-password')).resolves.toBeUndefined();
    expect(derivationCount() - before).toBe(1);
  });

  it('carries a well-formed dummy hash with the default parameters', async () => {
    const stored = await dummyHash();

    expect(stored).toMatch(STORED_FORMAT);
    const segments = segmentsOf(stored);
    expect(segments[1]).toBe(String(COST));
    expect(segments[2]).toBe(String(BLOCK_SIZE));
    expect(segments[3]).toBe(String(PARALLELISATION));
  });

  it('carries no state between verifications', async () => {
    const stored = await service.hash('the-right-password');

    await expect(service.verify('the-right-password', stored)).resolves.toBe(true);
    await expect(service.verify('the-wrong-password', stored)).resolves.toBe(false);
    await expect(service.verify('the-right-password', stored)).resolves.toBe(true);
  });
});
