import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../src/capabilities/service-runtime/connection/data-source';
import { valuesOfCheck } from './schema';
import type { Schema, SchemaCheck, SchemaColumn, SchemaForeignKey, SchemaTable } from './schema';

export interface DatabaseAddress {
  readonly host: string;
  readonly port: number;
  readonly user: string;
  readonly password: string;
  readonly database: string;
}

async function connected(address: DatabaseAddress): Promise<DataSource> {
  const dataSource = new DataSource(
    buildDataSourceOptions({
      host: address.host,
      port: address.port,
      user: address.user,
      password: address.password,
      name: address.database,
    }),
  );

  await dataSource.initialize();

  return dataSource;
}

export function addressOfTheService(): DatabaseAddress {
  const port = Number(process.env['DATABASE_PORT'] ?? '5432');

  return {
    host: process.env['DATABASE_HOST'] ?? '127.0.0.1',
    port,
    user: process.env['DATABASE_USER'] ?? 'strata',
    password: process.env['DATABASE_PASSWORD'] ?? '',
    database: process.env['DATABASE_NAME'] ?? 'strata',
  };
}

export function normaliseType(
  dataType: string,
  userType: string,
  length: number | null,
  precision: number | null,
  scale: number | null,
): string {
  if (dataType === 'USER-DEFINED') {
    return userType;
  }

  if (dataType === 'ARRAY') {
    return `${userType}[]`;
  }

  if (dataType === 'character varying') {
    return `varchar(${length ?? 0})`;
  }

  if (dataType === 'character') {
    return `char(${length ?? 0})`;
  }

  if (dataType === 'numeric') {
    return `numeric(${precision ?? 0},${scale ?? 0})`;
  }

  if (dataType === 'timestamp with time zone') {
    return 'timestamptz';
  }

  if (dataType === 'timestamp without time zone') {
    return 'timestamp';
  }

  if (dataType === 'time with time zone') {
    return 'timetz';
  }

  if (dataType === 'double precision') {
    return 'float8';
  }

  if (dataType === 'boolean') {
    return 'bool';
  }

  return dataType;
}

async function rowsOf(client: DataSource, sql: string): Promise<Record<string, unknown>[]> {
  const result = await client.query<Record<string, unknown>[]>(sql);

  return result;
}

export async function readSchema(address: DatabaseAddress): Promise<Schema> {
  const client = await connected(address);

  try {
    const tableRows = await rowsOf(
      client,
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'migrations'
       ORDER BY table_name`,
    );

    const columnRows = await rowsOf(
      client,
      `SELECT table_name, column_name, data_type, udt_name, is_nullable,
              character_maximum_length, numeric_precision, numeric_scale
       FROM information_schema.columns
       WHERE table_schema = 'public'
       ORDER BY table_name, ordinal_position`,
    );

    const keyRows = await rowsOf(
      client,
      `SELECT tc.table_name, tc.constraint_type, kcu.column_name, kcu.ordinal_position,
              ccu.table_name AS foreign_table_name, ccu.column_name AS foreign_column_name,
              rc.delete_rule
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.constraint_schema = tc.constraint_schema
       LEFT JOIN information_schema.constraint_column_usage ccu
         ON ccu.constraint_name = tc.constraint_name AND ccu.constraint_schema = tc.constraint_schema
       LEFT JOIN information_schema.referential_constraints rc
         ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.constraint_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE', 'FOREIGN KEY')
       ORDER BY tc.table_name, tc.constraint_type, tc.constraint_name, kcu.ordinal_position`,
    );

    const checkRows = await rowsOf(
      client,
      `SELECT tc.table_name, cc.check_clause
       FROM information_schema.table_constraints tc
       JOIN information_schema.check_constraints cc
         ON cc.constraint_name = tc.constraint_name AND cc.constraint_schema = tc.constraint_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type = 'CHECK'
       ORDER BY tc.table_name, cc.check_clause`,
    );

    const enumRows = await rowsOf(
      client,
      `SELECT t.typname AS name, e.enumlabel AS label
       FROM pg_type t
       JOIN pg_enum e ON e.enumtypid = t.oid
       JOIN pg_namespace n ON n.oid = t.typnamespace
       WHERE n.nspname = 'public'
       ORDER BY t.typname, e.enumsortorder`,
    );

    const columns = new Map<string, SchemaColumn[]>();

    for (const row of columnRows) {
      const table = String(row['table_name']);
      const column: SchemaColumn = {
        name: String(row['column_name']),
        type: normaliseType(
          String(row['data_type']),
          String(row['udt_name']),
          (row['character_maximum_length'] as number | null) ?? null,
          (row['numeric_precision'] as number | null) ?? null,
          (row['numeric_scale'] as number | null) ?? null,
        ),
        nullable: String(row['is_nullable']) === 'YES',
      };

      columns.set(table, [...(columns.get(table) ?? []), column]);
    }

    const primaryKeys = new Map<string, string[]>();
    const foreignKeys = new Map<string, SchemaForeignKey[]>();

    for (const row of keyRows) {
      const table = String(row['table_name']);
      const kind = String(row['constraint_type']);
      const column = String(row['column_name']);

      if (kind === 'PRIMARY KEY') {
        primaryKeys.set(table, [...(primaryKeys.get(table) ?? []), column]);
      } else if (kind === 'FOREIGN KEY') {
        const rule = row['delete_rule'];
        const key: SchemaForeignKey = {
          column,
          references: `${String(row['foreign_table_name'])}.${String(row['foreign_column_name'])}`,
          onDelete: typeof rule === 'string' ? rule : 'NO ACTION',
        };

        foreignKeys.set(table, [...(foreignKeys.get(table) ?? []), key]);
      }
    }

    const uniqueGroups = await rowsOf(
      client,
      `SELECT tc.table_name, tc.constraint_name, kcu.column_name, kcu.ordinal_position
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON kcu.constraint_name = tc.constraint_name AND kcu.constraint_schema = tc.constraint_schema
       WHERE tc.table_schema = 'public' AND tc.constraint_type = 'UNIQUE'
       ORDER BY tc.table_name, tc.constraint_name, kcu.ordinal_position`,
    );

    const groups = new Map<string, string[]>();

    for (const row of uniqueGroups) {
      const key = `${String(row['table_name'])}.${String(row['constraint_name'])}`;
      groups.set(key, [...(groups.get(key) ?? []), String(row['column_name'])]);
    }

    const composedUniques = new Map<string, string[][]>();

    for (const row of uniqueGroups) {
      const table = String(row['table_name']);
      const key = `${table}.${String(row['constraint_name'])}`;
      const columnsOfKey = groups.get(key) ?? [];

      if (!composedUniques.get(table)?.some((existing) => existing.join(',') === columnsOfKey.join(','))) {
        composedUniques.set(table, [...(composedUniques.get(table) ?? []), columnsOfKey]);
      }
    }

    const checks = new Map<string, SchemaCheck[]>();

    for (const row of checkRows) {
      const table = String(row['table_name']);
      const check: SchemaCheck = { values: valuesOfCheck(String(row['check_clause'])) };

      checks.set(table, [...(checks.get(table) ?? []), check]);
    }

    const enums: Record<string, string[]> = {};

    for (const row of enumRows) {
      const name = String(row['name']);

      enums[name] = [...(enums[name] ?? []), String(row['label'])];
    }

    const tables: SchemaTable[] = tableRows.map((row) => {
      const name = String(row['table_name']);

      return {
        name,
        columns: columns.get(name) ?? [],
        primaryKey: (primaryKeys.get(name) ?? []).sort(),
        foreignKeys: (foreignKeys.get(name) ?? []).sort((left, right) => left.column.localeCompare(right.column)),
        uniqueKeys: composedUniques.get(name) ?? [],
        checks: checks.get(name) ?? [],
      };
    });

    return { tables, enums };
  } finally {
    await client.destroy();
  }
}

export async function applySql(address: DatabaseAddress, sql: string): Promise<void> {
  const client = await connected(address);

  try {
    await client.query(sql);
  } finally {
    await client.destroy();
  }
}

export async function createDatabase(address: DatabaseAddress, name: string): Promise<void> {
  const client = await connected({ ...address, database: 'postgres' });

  try {
    await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.destroy();
  }
}

export async function dropDatabase(address: DatabaseAddress, name: string): Promise<void> {
  const client = await connected({ ...address, database: 'postgres' });

  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  } finally {
    await client.destroy();
  }
}
