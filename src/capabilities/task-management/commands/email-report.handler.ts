import { CommandHandler } from '@nestjs/cqrs';
import type { ICommandHandler } from '@nestjs/cqrs';
import { MailService } from '../reporting/mail.service';
import { ReportDeliveryService } from '../reporting/report-delivery.service';
import { EmailReportCommand } from './email-report.command';
import type { EmailReportResult } from './email-report.command';

   
                                    
  
                                                                              
                                                                           
                                                     
  
                                                                            
                                                                              
                            
   
@CommandHandler(EmailReportCommand)
export class EmailReportHandler implements ICommandHandler<EmailReportCommand, EmailReportResult> {
  constructor(
    private readonly mail: MailService,
    private readonly deliveries: ReportDeliveryService,
  ) {}

  async execute(command: EmailReportCommand): Promise<EmailReportResult> {
    await this.deliveries.deliver(command.reportId, command.to, () =>
      this.mail.send({
        to: command.to,
        subject: 'Your Strata report is ready',
        text: [
          'Your Strata report is ready.',
          '',
          `Open it here: ${command.link}`,
          '',
          'The link opens the document in the service. The document is not attached to this message, so every copy of it stays where it was made.',
        ].join('\n'),
      }),
    );

    return { reportId: command.reportId, to: command.to };
  }
}
