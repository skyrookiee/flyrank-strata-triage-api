import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { JobRepository } from '../jobs/job.repository';
import type { Job } from '../jobs/job';
import { EnqueueJobCommand } from './enqueue-job.command';

@CommandHandler(EnqueueJobCommand)
export class EnqueueJobHandler implements ICommandHandler<EnqueueJobCommand, Job> {
  constructor(private readonly jobs: JobRepository) {}

  async execute(command: EnqueueJobCommand): Promise<Job> {
    return this.jobs.enqueue(command.ownerId, 'report', { kind: command.kind, force: command.force });
  }
}
