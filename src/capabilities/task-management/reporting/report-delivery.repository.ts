import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export type DeliveryState = 'pending' | 'sending' | 'sent' | 'failed';

export interface DeliveryRow {
  readonly id: string;
  readonly reportId: string;
  readonly recipient: string;
  readonly state: DeliveryState;
  readonly attempts: number;
  readonly lastAttemptAt: Date;
  readonly sentAt: Date | null;
  readonly failureReason: string | null;
  readonly createdAt: Date;
}

interface DeliveryRowShape {
  id: string;
  report_id: string;
  recipient: string;
  state: DeliveryState;
  attempts: number;
  last_attempt_at: Date;
  sent_at: Date | null;
  failure_reason: string | null;
  created_at: Date;
}

const COLUMNS = 'id, report_id, recipient, state, attempts, last_attempt_at, sent_at, failure_reason, created_at';

const STALE_SENDING = "last_attempt_at < now() - interval '1 minute'";

function toRow(row: DeliveryRowShape): DeliveryRow {
  return {
    id: row.id,
    reportId: row.report_id,
    recipient: row.recipient,
    state: row.state,
    attempts: row.attempts,
    lastAttemptAt: row.last_attempt_at,
    sentAt: row.sent_at,
    failureReason: row.failure_reason,
    createdAt: row.created_at,
  };
}

@Injectable()
export class ReportDeliveryRepository {
  constructor(private readonly dataSource: DataSource) {}

     
                                                                          
    
                                                                             
                                                                           
                                                                     
                                                                            
     
  async claim(reportId: string, recipient: string): Promise<DeliveryRow | null> {
    await this.dataSource.query(
      `INSERT INTO report_deliveries (report_id, recipient) VALUES ($1, $2) ON CONFLICT (report_id, recipient) DO NOTHING`,
      [reportId, recipient],
    );

    const [rows] = await this.dataSource.query<[DeliveryRowShape[], number]>(
      `UPDATE report_deliveries
          SET state = 'sending', attempts = attempts + 1, last_attempt_at = now(), failure_reason = NULL
        WHERE report_id = $1 AND recipient = $2
          AND (state IN ('pending', 'failed') OR (state = 'sending' AND ${STALE_SENDING}))
        RETURNING ${COLUMNS}`,
      [reportId, recipient],
    );
    const row = rows[0];

    return row === undefined ? null : toRow(row);
  }

  async find(reportId: string, recipient: string): Promise<DeliveryRow | null> {
    const rows = await this.dataSource.query<DeliveryRowShape[]>(
      `SELECT ${COLUMNS} FROM report_deliveries WHERE report_id = $1 AND recipient = $2`,
      [reportId, recipient],
    );
    const row = rows[0];

    return row === undefined ? null : toRow(row);
  }

  async markSent(reportId: string, recipient: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE report_deliveries SET state = 'sent', sent_at = now(), failure_reason = NULL WHERE report_id = $1 AND recipient = $2`,
      [reportId, recipient],
    );
  }

  async markFailed(reportId: string, recipient: string, reason: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE report_deliveries SET state = 'failed', failure_reason = $3 WHERE report_id = $1 AND recipient = $2`,
      [reportId, recipient, reason.slice(0, 200)],
    );
  }
}
