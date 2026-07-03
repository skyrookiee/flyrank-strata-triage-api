import { PasswordService } from '../../src/capabilities/auth/password/password.service';
import { buildTestDataSource } from '../support/database';

const STORED_FORMAT = /^scrypt\$\d+\$\d+\$\d+\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/;

describe('the stored credential', () => {
  const service = new PasswordService();

  it('round-trips through the credential column and holds no part of the password', async () => {
    const dataSource = buildTestDataSource();

    try {
      await dataSource.initialize();

      const password = 'a-password-with-a-particular-shape';
      const stored = await service.hash(password);

      await dataSource.query("INSERT INTO users (email, password_hash) VALUES ('round-trip@example.com', $1)", [
        stored,
      ]);

      const rows = await dataSource.query<{ password_hash: string }[]>(
        "SELECT password_hash FROM users WHERE email = 'round-trip@example.com'",
      );
      const readBack = rows[0]?.password_hash;

      expect(readBack).toBe(stored);
      expect(readBack).toMatch(STORED_FORMAT);
      expect(readBack).not.toContain(password);
      await expect(service.verify(password, readBack ?? '')).resolves.toBe(true);
    } finally {
      if (dataSource.isInitialized) {
        await dataSource.destroy();
      }
    }
  });
});
