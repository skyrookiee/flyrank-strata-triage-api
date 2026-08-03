import { Injectable } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import type { Report, ReportKind } from './report';
import type { ReportRow } from './report-mapping';
import { REPORT_COLUMN_LIST, REPORT_SELECT, toReport } from './report-mapping';
import type { ReportListing } from './report-listing';
import { buildReportListingStatements } from './report-statements';

export type ReportRegistration =
  { readonly created: true; readonly report: Report } | { readonly created: false; readonly report: Report };

export interface ReportPage {
  readonly items: readonly Report[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

@Injectable()
export class ReportRepository {
  constructor(private readonly dataSource: DataSource) {}

  async list(ownerId: string, listing: ReportListing): Promise<ReportPage> {
    const statements = buildReportListingStatements(ownerId, listing);
    const [rows, counted] = await Promise.all([
      this.dataSource.query<ReportRow[]>(statements.page.sql, statements.page.parameters),
      this.dataSource.query<{ total: string }[]>(statements.count.sql, statements.count.parameters),
    ]);
    const total = Number(counted[0]?.total ?? 0);
    const pageSize = Math.max(1, listing.pageSize);

    return {
      items: rows.map(toReport),
      page: Math.max(1, listing.page),
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async findByDay(ownerId: string, kind: ReportKind, day: string, paramsHash: string): Promise<Report | null> {
    const rows = await this.dataSource.query<ReportRow[]>(
      `${REPORT_SELECT} WHERE owner_id = $1 AND kind = $2 AND day = $3 AND params_hash = $4 AND forced = false`,
      [ownerId, kind, day, paramsHash],
    );
    const row = rows[0];

    return row === undefined ? null : toReport(row);
  }

  async findById(ownerId: string, id: string): Promise<Report | null> {
    const rows = await this.dataSource.query<ReportRow[]>(`${REPORT_SELECT} WHERE owner_id = $1 AND id = $2`, [
      ownerId,
      id,
    ]);
    const row = rows[0];

    return row === undefined ? null : toReport(row);
  }

     
                                          
    
                                                                      
                                                 
     
  async remove(ownerId: string, id: string): Promise<boolean> {
    const [rows] = await this.dataSource.query<[{ id: string }[], number]>(
      'DELETE FROM reports WHERE owner_id = $1 AND id = $2 RETURNING id',
      [ownerId, id],
    );

    return rows.length > 0;
  }

     
                                                                  
    
                                                                             
                                                                     
     
  async findExpired(now: Date): Promise<readonly Report[]> {
    const rows = await this.dataSource.query<ReportRow[]>(
      `${REPORT_SELECT} WHERE expires_at < $1 AND state <> 'expired'`,
      [now],
    );

    return rows.map(toReport);
  }

     
                                                 
    
                                                                          
                                                                            
     
  async markReady(id: string, filePath: string, byteSize: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE reports SET state = 'ready', failure_reason = NULL, file_path = $2, byte_size = $3 WHERE id = $1`,
      [id, filePath, byteSize],
    );
  }

     
                                                     
    
                                                                           
                                                                           
     
  async markFailed(id: string, reason: string): Promise<void> {
    await this.dataSource.query(`UPDATE reports SET state = 'failed', failure_reason = $2 WHERE id = $1`, [id, reason]);
  }

  async markExpired(id: string): Promise<void> {
    await this.dataSource.query(`UPDATE reports SET state = 'expired' WHERE id = $1`, [id]);
  }

  async allIds(): Promise<readonly string[]> {
    const rows = await this.dataSource.query<{ id: string }[]>('SELECT id FROM reports');

    return rows.map((row) => row.id);
  }

  async record(report: Report): Promise<ReportRegistration> {
    try {
      const rows = await this.dataSource.query<ReportRow[]>(
        `INSERT INTO reports (id, owner_id, kind, day, period_from, period_to, expires_at, params_hash, forced, file_path, byte_size, state, failure_reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         RETURNING ${REPORT_COLUMN_LIST}`,
        [
          report.id,
          report.ownerId,
          report.kind,
          report.day,
          report.periodFrom,
          report.periodTo,
          report.expiresAt,
          report.paramsHash,
          report.forced,
          report.filePath,
          report.byteSize,
          report.state,
          report.failureReason,
          report.createdAt,
        ],
      );
      const row = rows[0];

      if (row === undefined) {
        throw new Error('the database returned no row for the report it recorded');
      }

      return { created: true, report: toReport(row) };
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }

      const existing = await this.findByDay(report.ownerId, report.kind, report.day, report.paramsHash);

      if (existing === null) {
        throw error;
      }

      return { created: false, report: existing };
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) {
    return false;
  }

  const driver = (error as { driverError?: { code?: string } }).driverError;

  return driver?.code === '23505';
}
