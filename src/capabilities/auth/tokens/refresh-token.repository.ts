import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface RefreshTokenRow {
  readonly id: string;
  readonly ownerId: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

interface RefreshTokenRowShape {
  id: string;
  owner_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
}

const COLUMNS = 'id, owner_id, token_hash, expires_at, revoked_at, created_at';

function toRow(row: RefreshTokenRowShape): RefreshTokenRow {
  return {
    id: row.id,
    ownerId: row.owner_id,
    tokenHash: row.token_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

@Injectable()
export class RefreshTokenRepository {
  constructor(private readonly dataSource: DataSource) {}

  async insert(ownerId: string, tokenHash: string, expiresAt: Date): Promise<void> {
    await this.dataSource.query('INSERT INTO refresh_tokens (owner_id, token_hash, expires_at) VALUES ($1, $2, $3)', [
      ownerId,
      tokenHash,
      expiresAt,
    ]);
  }

  async findLiveByHash(tokenHash: string, now: Date): Promise<RefreshTokenRow | null> {
    const rows = await this.dataSource.query<RefreshTokenRowShape[]>(
      `SELECT ${COLUMNS} FROM refresh_tokens
        WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2`,
      [tokenHash, now],
    );
    const row = rows[0];

    return row === undefined ? null : toRow(row);
  }

  async withdrawByHash(tokenHash: string, now: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE refresh_tokens SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash, now],
    );
  }
}
