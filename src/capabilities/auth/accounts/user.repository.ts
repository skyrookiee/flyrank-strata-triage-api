import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Account } from './account.entity';
import { normaliseEmailAddress } from './email-address';

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
  updated_at: Date;
}

const ACCOUNT_COLUMNS = 'id, email, password_hash, created_at, updated_at';

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

@Injectable()
export class UserRepository {
  constructor(private readonly dataSource: DataSource) {}

  async findByEmailAddress(address: string): Promise<Account | null> {
    const rows = await this.dataSource.query<AccountRow[]>(
      `SELECT ${ACCOUNT_COLUMNS} FROM users WHERE lower(email) = $1`,
      [normaliseEmailAddress(address)],
    );
    const row = rows[0];

    return row === undefined ? null : toAccount(row);
  }

  async findById(id: string): Promise<Account | null> {
    const rows = await this.dataSource.query<AccountRow[]>(`SELECT ${ACCOUNT_COLUMNS} FROM users WHERE id = $1`, [id]);
    const row = rows[0];

    return row === undefined ? null : toAccount(row);
  }

  async insert(email: string, passwordHash: string): Promise<Account> {
    const rows = await this.dataSource.query<AccountRow[]>(
      `INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING ${ACCOUNT_COLUMNS}`,
      [email, passwordHash],
    );
    const row = rows[0];
    if (row === undefined) {
      throw new Error('the database returned no row for the inserted account');
    }

    return toAccount(row);
  }

  async replacePasswordHash(id: string, passwordHash: string): Promise<Account> {
    const rows = await this.dataSource.query<AccountRow[]>(
      `WITH changed AS (UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2 RETURNING ${ACCOUNT_COLUMNS}) SELECT * FROM changed`,
      [passwordHash, id],
    );
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the account whose password was replaced');
    }

    return toAccount(row);
  }
}
