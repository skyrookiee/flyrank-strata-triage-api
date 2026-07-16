import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { DataSource } from 'typeorm';
import { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const authRoot = join(workspaceRoot, 'src', 'capabilities', 'auth');

const ADDRESS = 'ada@example.com';
const IDENTIFIER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const HASH = 'scrypt$32768$8$3$c2FsdA==$a2V5';
const CREATED_AT = new Date('2026-10-25T09:12:03.118Z');

function aDataSource(statements: string[]): DataSource {
  return {
    query: (statement: string) => {
      statements.push(statement);

      return Promise.resolve([
        {
          id: IDENTIFIER,
          email: ADDRESS,
          password_hash: HASH,
          created_at: CREATED_AT,
          updated_at: CREATED_AT,
        },
      ]);
    },
  } as unknown as DataSource;
}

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

describe('the credential is read where it is needed', () => {
  it('resolves the caller from the identity', () => {
    const files = capabilityFiles(authRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const resolvers = files
      .filter((file) => (sources.get(file) ?? '').includes('.findIdentityById('))
      .map((file) => relative(workspaceRoot, file))
      .sort();

    expect(resolvers).toEqual(
      [
        relative(workspaceRoot, join(authRoot, 'authentication', 'authentication.guard.ts')),
        relative(workspaceRoot, join(authRoot, 'authentication', 'current-account.handler.ts')),
        relative(workspaceRoot, join(authRoot, 'refresh', 'refresh.handler.ts')),
      ].sort(),
    );
  });

  it('answers with the credential only for the lookup by address', async () => {
    const accounts = new UserRepository(aDataSource([]));

    const answers = {
      'the lookup by address': await accounts.findByEmailAddress(ADDRESS),
      'the lookup by identifier': await accounts.findIdentityById(IDENTIFIER),
      'the insert': await accounts.insert(ADDRESS, HASH),
      'the replaced password': await accounts.replacePasswordHash(IDENTIFIER, HASH),
    };

    const withCredential = Object.entries(answers)
      .filter(([, answer]) => Object.keys(answer ?? {}).includes('passwordHash'))
      .map(([name]) => name);

    expect(withCredential).toEqual(['the lookup by address']);
  });

  it('reads no credential when it reads an account by identifier', async () => {
    const statements: string[] = [];
    const accounts = new UserRepository(aDataSource(statements));

    await accounts.findIdentityById(IDENTIFIER);

    expect(statements.join(' ')).not.toContain('password_hash');
  });
});
