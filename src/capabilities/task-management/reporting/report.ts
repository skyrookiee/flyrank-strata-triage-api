import type { ReportKind } from './report-kind';

export type { ReportKind };

export type ReportState = 'pending' | 'ready';

export interface Report {
  readonly id: string;
  readonly ownerId: string;
  readonly kind: ReportKind;
  readonly day: string;
  readonly periodFrom: Date;
  readonly periodTo: Date;
  readonly expiresAt: Date;
  readonly paramsHash: string;
  readonly forced: boolean;
  readonly filePath: string;
  readonly byteSize: number;
  readonly state: ReportState;
  readonly createdAt: Date;
}
