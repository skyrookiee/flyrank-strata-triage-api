import { CommandBus } from '@nestjs/cqrs';
import type { INestApplication } from '@nestjs/common';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { UserRepository } from '../../src/capabilities/auth/accounts/user.repository';
import { EmailAlreadyRegisteredError } from '../../src/capabilities/service-runtime/errors/service-error';
import { createApplication } from '../support/application';
import { buildTestDataSource } from '../support/database';

const STORED_FORMAT = /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

describe('the registration command', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let accounts: UserRepository;

  beforeAll(async () => {
    app = await createApplication();
    commandBus = app.get(CommandBus);
    accounts = app.get(UserRepository);
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers an account and reports what the database assigned', async () => {
    const registered = await commandBus.execute<{ id: string; email: string; createdAt: Date }>(
      new RegisterAccountCommand('ada@example.com', 'a-long-enough-password'),
    );

    expect(registered.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(registered.email).toBe('ada@example.com');
    expect(registered.createdAt).toBeInstanceOf(Date);

    const rows = await accounts.findByEmailAddress('ada@example.com');
    expect(rows?.id).toBe(registered.id);
    expect(rows?.createdAt.getTime()).toBe(registered.createdAt.getTime());
  });

  it('stores the address in its canonical form', async () => {
    const registered = await commandBus.execute<{ id: string; email: string }>(
      new RegisterAccountCommand('  ADA@Canonical.COM  ', 'a-long-enough-password'),
    );

    expect(registered.email).toBe('ada@canonical.com');

    const stored = await accounts.findByEmailAddress('ada@canonical.com');
    expect(stored?.email).toBe('ada@canonical.com');
  });

  it('stores a hash and no part of the password', async () => {
    const password = 'a-particular-password-shape';
    await commandBus.execute(new RegisterAccountCommand('grace@example.com', password));

    const stored = await accounts.findByEmailAddress('grace@example.com');

    expect(stored?.passwordHash).toMatch(STORED_FORMAT);
    expect(stored?.passwordHash).not.toContain(password);
  });

  it('rejects a second registration of the same address and leaves one row', async () => {
    await commandBus.execute(new RegisterAccountCommand('linus@example.com', 'a-long-enough-password'));

    await expect(
      commandBus.execute(new RegisterAccountCommand('linus@example.com', 'another-long-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);

    const dataSource = buildTestDataSource();
    await dataSource.initialize();
    try {
      const rows = await dataSource.query<{ count: string }[]>(
        "SELECT count(*) FROM users WHERE lower(email) = 'linus@example.com'",
      );
      expect(rows[0]?.count).toBe('1');
    } finally {
      await dataSource.destroy();
    }
  });

  it('rejects the same address written in a different case', async () => {
    await commandBus.execute(new RegisterAccountCommand('margaret@example.com', 'a-long-enough-password'));

    await expect(
      commandBus.execute(new RegisterAccountCommand('MARGARET@EXAMPLE.COM', 'another-long-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('rejects the same address written with surrounding whitespace', async () => {
    await commandBus.execute(new RegisterAccountCommand('edsger@example.com', 'a-long-enough-password'));

    await expect(
      commandBus.execute(new RegisterAccountCommand('  edsger@example.com  ', 'another-long-password')),
    ).rejects.toBeInstanceOf(EmailAlreadyRegisteredError);
  });

  it('resolves one of two concurrent registrations of the same address and rejects the other', async () => {
    const outcomes = await Promise.allSettled([
      commandBus.execute(new RegisterAccountCommand('concurrent@example.com', 'a-long-enough-password')),
      commandBus.execute(new RegisterAccountCommand('concurrent@example.com', 'another-long-password')),
    ]);

    const resolved = outcomes.filter((outcome) => outcome.status === 'fulfilled');
    const rejected = outcomes.filter((outcome) => outcome.status === 'rejected');

    expect(resolved).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(EmailAlreadyRegisteredError);

    const dataSource = buildTestDataSource();
    await dataSource.initialize();
    try {
      const rows = await dataSource.query<{ count: string }[]>(
        "SELECT count(*) FROM users WHERE lower(email) = 'concurrent@example.com'",
      );
      expect(rows[0]?.count).toBe('1');
    } finally {
      await dataSource.destroy();
    }
  });

  it('stores a different hash for two accounts with the same password', async () => {
    const password = 'the-same-password-for-two-accounts';
    await commandBus.execute(new RegisterAccountCommand('first@example.com', password));
    await commandBus.execute(new RegisterAccountCommand('second@example.com', password));

    const first = await accounts.findByEmailAddress('first@example.com');
    const second = await accounts.findByEmailAddress('second@example.com');

    expect(first?.passwordHash).not.toBe(second?.passwordHash);
  });

  it('returns the same account from the lookup by address and the lookup by identifier', async () => {
    const registered = await commandBus.execute<{ id: string }>(
      new RegisterAccountCommand('barbara@example.com', 'a-long-enough-password'),
    );

    const byAddress = await accounts.findByEmailAddress('barbara@example.com');
    const byId = await accounts.findIdentityById(registered.id);

    expect(byAddress).not.toBeNull();
    expect(byId?.id).toBe(byAddress?.id);
    expect(byId?.email).toBe(byAddress?.email);
    expect(byId).not.toHaveProperty('passwordHash');
  });

  it('returns nothing for an address that does not exist', async () => {
    await expect(accounts.findByEmailAddress('nobody@example.com')).resolves.toBeNull();
  });

  it('fails the statement rather than returning nothing for an identifier that is not a uuid', async () => {
    await expect(accounts.findIdentityById('not-a-uuid')).rejects.toBeDefined();
  });

  it('propagates the failure unchanged when the database is unreachable', async () => {
    const dataSource = buildTestDataSource();
    await dataSource.initialize();
    await dataSource.destroy();

    const unreachable = {
      insert: async () => {
        await dataSource.query('SELECT 1');
        throw new Error('the insert should not have been reached');
      },
    } as unknown as UserRepository;

    const { RegisterAccountHandler } = await import('../../src/capabilities/auth/accounts/registration.handler');
    const { PasswordService } = await import('../../src/capabilities/auth/password/password.service');
    const { AttemptLimiter } = await import('../../src/capabilities/auth/limits/attempt-limiter');
    const handler = new RegisterAccountHandler(unreachable, new PasswordService(), new AttemptLimiter(5, 900_000));

    await expect(
      handler.execute(new RegisterAccountCommand('unreachable@example.com', 'a-long-enough-password')),
    ).rejects.not.toBeInstanceOf(EmailAlreadyRegisteredError);
  });
});
