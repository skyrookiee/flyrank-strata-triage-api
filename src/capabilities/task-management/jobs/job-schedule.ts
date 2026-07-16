export interface ScheduleFire {
  readonly id: string;
  readonly scheduleId: string;
  readonly jobId: string | null;
  readonly dueAt: Date;
  readonly firedAt: Date;
  readonly late: boolean;
}
