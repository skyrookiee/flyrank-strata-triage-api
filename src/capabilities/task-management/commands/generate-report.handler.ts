import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { Inject } from '@nestjs/common';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { JobRepository } from '../jobs/job.repository';
import { ReportMaker } from '../reporting/report-maker';
import { resolveReportPeriod } from '../reporting/report-period';
import { GenerateReportCommand } from './generate-report.command';
import type { GenerateReportResult } from './generate-report.command';

@CommandHandler(GenerateReportCommand)
export class GenerateReportHandler implements ICommandHandler<GenerateReportCommand, GenerateReportResult> {
  constructor(
    private readonly maker: ReportMaker,
    private readonly jobs: JobRepository,
    @Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration,
  ) {}

     
                                                                          
                   
    
                                                                         
                                                                       
                                                                           
                                                
     
  async execute(command: GenerateReportCommand): Promise<GenerateReportResult> {
    const period = resolveReportPeriod(command.period, new Date());
    const data = await this.maker.read(command.ownerId, command.kind, period);
    const day = data.generatedAt.toISOString().slice(0, 10);

    if (!command.force) {
      const existing = await this.maker.findOfTheShape(command.ownerId, command.kind, day, period);

      if (existing !== null) {
        return { report: existing, created: false, pending: existing.state === 'pending' };
      }
    }

    if (command.later) {
      const admitted = await this.maker.admit(command.ownerId, command.kind, command.force, data);

      await this.jobs.enqueue(
        command.ownerId,
        'report',
        { kind: command.kind, force: command.force, reportId: admitted.id },
        this.configuration.jobs.maxAttempts,
      );

      return { report: admitted, created: true, pending: true };
    }

    const drawn = await this.maker.draw(data);
    const registration = await this.maker.record(command.ownerId, command.kind, command.force, drawn);

    return { report: registration.report, created: registration.created, pending: false };
  }
}
