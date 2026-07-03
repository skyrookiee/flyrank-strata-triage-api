import { getMetadataArgsStorage } from 'typeorm';
import { Account } from '../../src/capabilities/auth/accounts/account.entity';

function accountColumns(): { propertyName: string; name: string; primary: boolean; generated: boolean }[] {
  const storage = getMetadataArgsStorage();

  return storage.columns
    .filter((column) => column.target === Account)
    .map((column) => ({
      propertyName: column.propertyName,
      name: column.options.name ?? column.propertyName,
      primary: column.options.primary === true,
      generated: column.options.generated === true,
    }));
}

describe('the account entity', () => {
  it('declares exactly the five columns of the users table', () => {
    expect(
      accountColumns()
        .map((column) => column.propertyName)
        .sort(),
    ).toEqual(['createdAt', 'email', 'id', 'passwordHash', 'updatedAt']);
  });

  it('maps the camel-case properties onto the schema column names', () => {
    const names = Object.fromEntries(accountColumns().map((column) => [column.propertyName, column.name]));

    expect(names).toEqual({
      id: 'id',
      email: 'email',
      passwordHash: 'password_hash',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    });
  });

  it('does not let the application choose the identifier', () => {
    const identifier = accountColumns().find((column) => column.propertyName === 'id');

    expect(identifier?.primary).toBe(true);
    expect(identifier?.generated).toBe(false);
  });
});
