import type { Report, ReportKind, ReportState } from './report';

export const REPORT_COLUMNS = [
  'id',
  'owner_id',
  'kind',
  'day',
  'period_from',
  'period_to',
  'expires_at',
  'params_hash',
  'forced',
  'file_path',
  'byte_size',
  'state',
  'failure_reason',
  'created_at',
] as const;

export interface ReportRow {
  readonly id: string;
  readonly owner_id: string;
  readonly kind: string;
  readonly day: string;
  readonly period_from: Date;
  readonly period_to: Date;
  readonly expires_at: Date;
  readonly params_hash: string;
  readonly forced: boolean;
  readonly file_path: string;
  readonly byte_size: number;
  readonly state: string;
  readonly failure_reason: string | null;
  readonly created_at: Date;
}

export const REPORT_COLUMN_LIST = REPORT_COLUMNS.map((column) =>
  column === 'day' ? `to_char(day, 'YYYY-MM-DD') AS day` : column,
).join(', ');

export const REPORT_SELECT = `SELECT ${REPORT_COLUMN_LIST} FROM reports`;

export function toReport(row: ReportRow): Report {
  return {
    id: row.id,
    ownerId: row.owner_id,
    kind: row.kind as ReportKind,
    day: row.day,
    periodFrom: row.period_from,
    periodTo: row.period_to,
    expiresAt: row.expires_at,
    paramsHash: row.params_hash,
    forced: row.forced,
    filePath: row.file_path,
    byteSize: row.byte_size,
    state: row.state as ReportState,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
  };
}
