import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface RefreshTokenRow {
  readonly id: string;
  readonly ownerId: string;
  readonly tokenHash: string;
  readonly familyId: string;
  readonly replacedBy: string | null;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
}

interface RefreshTokenRowShape {
  id: string;
  owner_id: string;
  token_hash: string;
  family_id: string;
  replaced_by: string | null;
  expires_at: Date;
  revoked_at: Date | null;
  created_at: Date;
}

const COLUMNS = 'id, owner_id, token_hash, family_id, replaced_by, expires_at, revoked_at, created_at';

function toRow(row: RefreshTokenRowShape): RefreshTokenRow {
  return {
    id: row.id,
    ownerId: row.owner_id,
    tokenHash: row.token_hash,
    familyId: row.family_id,
    replacedBy: row.replaced_by,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

@Injectable()
export class RefreshTokenRepository {
  constructor(private readonly dataSource: DataSource) {}

     
                                                      
    
                                                                            
                                                                              
                                                            
     
  async insert(
    ownerId: string,
    tokenHash: string,
    expiresAt: Date,
    familyId: string = randomUUID(),
  ): Promise<RefreshTokenRow> {
    const rows = await this.dataSource.query<RefreshTokenRowShape[]>(
      `INSERT INTO refresh_tokens (owner_id, token_hash, expires_at, family_id) VALUES ($1, $2, $3, $4) RETURNING ${COLUMNS}`,
      [ownerId, tokenHash, expiresAt, familyId],
    );
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the issued refresh token');
    }

    return toRow(row);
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

     
                                
    
                                                                             
                                                                            
        
     
  async findByHash(tokenHash: string): Promise<RefreshTokenRow | null> {
    const rows = await this.dataSource.query<RefreshTokenRowShape[]>(
      `SELECT ${COLUMNS} FROM refresh_tokens WHERE token_hash = $1`,
      [tokenHash],
    );
    const row = rows[0];

    return row === undefined ? null : toRow(row);
  }

     
                                                                          
    
                                                                               
                                                                              
                                                                             
                                             
     
  async rotate(
    presented: RefreshTokenRow,
    replacementHash: string,
    replacementExpiresAt: Date,
    now: Date,
  ): Promise<RefreshTokenRow | null> {
    const replacementId = randomUUID();

    return this.dataSource.transaction(async (manager) => {
      const locked = await manager.query<{ id: string }[]>(
        'SELECT id FROM refresh_tokens WHERE id = $1 AND revoked_at IS NULL FOR UPDATE',
        [presented.id],
      );

      if (locked.length === 0) {
        return null;
      }

      const spent = await manager.query<{ id: string }[]>(
        `UPDATE refresh_tokens SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL RETURNING id`,
        [presented.id, now],
      );

      if (spent.length === 0) {
        return null;
      }

      const rows = await manager.query<RefreshTokenRowShape[]>(
        `INSERT INTO refresh_tokens (id, owner_id, token_hash, expires_at, family_id) VALUES ($1, $2, $3, $4, $5) RETURNING ${COLUMNS}`,
        [replacementId, presented.ownerId, replacementHash, replacementExpiresAt, presented.familyId],
      );
      const row = rows[0];

      if (row === undefined) {
        throw new Error('the database returned no row for the rotated refresh token');
      }

      await manager.query('UPDATE refresh_tokens SET replaced_by = $2 WHERE id = $1', [presented.id, replacementId]);

      return toRow(row);
    });
  }

  async revokeFamily(familyId: string, now: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE refresh_tokens SET revoked_at = $2 WHERE family_id = $1 AND revoked_at IS NULL',
      [familyId, now],
    );
  }

  async revokeAllForOwner(ownerId: string, now: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE refresh_tokens SET revoked_at = $2 WHERE owner_id = $1 AND revoked_at IS NULL',
      [ownerId, now],
    );
  }

  async withdrawByHash(tokenHash: string, now: Date): Promise<void> {
    await this.dataSource.query(
      'UPDATE refresh_tokens SET revoked_at = $2 WHERE token_hash = $1 AND revoked_at IS NULL',
      [tokenHash, now],
    );
  }
}
