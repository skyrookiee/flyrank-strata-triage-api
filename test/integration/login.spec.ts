import { CommandBus } from '@nestjs/cqrs';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoginCommand } from '../../src/capabilities/auth/login/login.command';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { TokenService } from '../../src/capabilities/auth/tokens/token.service';
import { InvalidCredentialsError } from '../../src/capabilities/service-runtime/errors/service-error';
import { createApplication } from '../support/application';

const PASSWORD = 'a-long-enough-password';

describe('the login command', () => {
  let app: INestApplication;
  let commandBus: CommandBus;
  let dataSource: DataSource;
  let tokens: TokenService;

  beforeAll(async () => {
    app = await createApplication();
    commandBus = app.get(CommandBus);
    dataSource = app.get(DataSource);
    tokens = app.get(TokenService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('verifies the credential against the stored hash and issues a token for that account', async () => {
    const account = await commandBus.execute<{ id: string; email: string }>(
      new RegisterAccountCommand('ada@example.com', PASSWORD),
    );

    const issued = await commandBus.execute<{ accessToken: string; tokenType: string; expiresIn: number }>(
      new LoginCommand('ada@example.com', PASSWORD),
    );

    expect(issued.tokenType).toBe('Bearer');
    expect(issued.expiresIn).toBe(900);

    const claims = tokens.verify(issued.accessToken);
    expect(claims?.sub).toBe(account.id);
    expect(claims?.email).toBe('ada@example.com');
  });

  it('finds the account whatever the capitalisation of the submitted address', async () => {
    await commandBus.execute(new RegisterAccountCommand('grace@example.com', PASSWORD));

    const issued = await commandBus.execute<{ accessToken: string }>(
      new LoginCommand('  GRACE@Example.COM  ', PASSWORD),
    );

    expect(typeof issued.accessToken).toBe('string');
  });

  it('refuses a wrong password with the invalid-credentials error', async () => {
    await commandBus.execute(new RegisterAccountCommand('linus@example.com', PASSWORD));

    await expect(
      commandBus.execute(new LoginCommand('linus@example.com', 'a-different-password')),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('refuses an unknown address with the same error', async () => {
    await expect(commandBus.execute(new LoginCommand('nobody@example.com', PASSWORD))).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
  });

  it('refuses a corrupt stored credential rather than failing', async () => {
    await commandBus.execute(new RegisterAccountCommand('ken@example.com', PASSWORD));
    await dataSource.query("UPDATE users SET password_hash = 'not-a-hash' WHERE email = $1", ['ken@example.com']);

    await expect(commandBus.execute(new LoginCommand('ken@example.com', PASSWORD))).rejects.toBeInstanceOf(
      InvalidCredentialsError,
    );
  });
});
