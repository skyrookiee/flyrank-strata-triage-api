import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { Inject } from '@nestjs/common';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { JobRepository } from '../jobs/job.repository';
import type { Job } from '../jobs/job';
import { EnqueueJobCommand } from './enqueue-job.command';

@CommandHandler(EnqueueJobCommand)
export class EnqueueJobHandler implements ICommandHandler<EnqueueJobCommand, Job> {
  constructor(
    private readonly jobs: JobRepository,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

  async execute(command: EnqueueJobCommand): Promise<Job> {
    return this.jobs.enqueue(
      command.ownerId,
      'report',
      { kind: command.kind, force: command.force },
      this.configuration.jobs.maxAttempts,
    );
  }
}
