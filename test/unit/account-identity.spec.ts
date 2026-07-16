import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { identityOf } from '../../src/capabilities/auth/accounts/account-identity';
import type { Account } from '../../src/capabilities/auth/accounts/account.entity';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const authRoot = join(workspaceRoot, 'src', 'capabilities', 'auth');

const THE_IDENTITY = 'id: account.id, email: account.email, createdAt: account.createdAt';

const ACCOUNT: Account = {
  id: '9d1f2a3b-4c5d-4e6f-8a9b-0c1d2e3f4a5b',
  email: 'ada@example.com',
  passwordHash: 'a-hash-of-the-password',
  createdAt: new Date('2026-10-26T10:00:00.000Z'),
  updatedAt: new Date('2026-10-26T10:00:00.000Z'),
};

function capabilityFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...capabilityFiles(path));
    } else if (entry.name.endsWith('.ts')) {
      found.push(path);
    }
  }

  return found;
}

describe('the identity of an account is made one way', () => {
  it('makes the identity in one place', () => {
    const files = capabilityFiles(authRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const makers = files.filter((file) => (sources.get(file) ?? '').includes(THE_IDENTITY));

    expect(makers.map((file) => relative(workspaceRoot, file))).toEqual([
      relative(workspaceRoot, join(authRoot, 'accounts', 'account-identity.ts')),
    ]);
  });

  it('carries the identifier, the address and the moment of creation', () => {
    expect(identityOf(ACCOUNT)).toEqual({
      id: ACCOUNT.id,
      email: ACCOUNT.email,
      createdAt: ACCOUNT.createdAt,
    });
  });

  it('carries three members and nothing else', () => {
    expect(Object.keys(identityOf(ACCOUNT)).sort()).toEqual(['createdAt', 'email', 'id']);
  });
});
