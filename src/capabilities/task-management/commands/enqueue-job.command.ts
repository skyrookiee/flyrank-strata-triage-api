import { Command } from '@nestjs/cqrs';
import type { Job } from '../jobs/job';
import type { ReportKind } from '../reporting/report';

export class EnqueueJobCommand extends Command<Job> {
  constructor(
    public readonly ownerId: string,
    public readonly kind: ReportKind,
    public readonly force: boolean,
  ) {
    super();
  }
}
