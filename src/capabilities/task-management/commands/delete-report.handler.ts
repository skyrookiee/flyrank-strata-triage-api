import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { ReportNotFoundError } from '../../service-runtime/errors/service-error';
import { isReportIdentifier } from '../reporting/report-identifier';
import { ReportFileStore } from '../reporting/report-file-store';
import { ReportRepository } from '../reporting/report.repository';
import { DeleteReportCommand } from './delete-report.command';

@CommandHandler(DeleteReportCommand)
export class DeleteReportHandler implements ICommandHandler<DeleteReportCommand, void> {
  constructor(
    private readonly reports: ReportRepository,
    private readonly files: ReportFileStore,
  ) {}

     
                                                                    
    
                                                                         
                                                                      
                                   
     
  async execute(command: DeleteReportCommand): Promise<void> {
    if (!isReportIdentifier(command.reportId)) {
      throw new ReportNotFoundError();
    }

    const report = await this.reports.findById(command.ownerId, command.reportId);

    if (report === null) {
      throw new ReportNotFoundError();
    }

    await this.reports.remove(command.ownerId, command.reportId);
    await this.files.remove(report.id);
  }
}
