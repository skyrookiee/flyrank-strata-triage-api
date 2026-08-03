import { Injectable, Logger } from '@nestjs/common';
import { ReportDeliveryRepository } from './report-delivery.repository';

export type DeliveryOutcome = 'sent' | 'already_sent' | 'in_flight';

   
                                                               
  
                                                                            
                                                                           
                                                                             
                                                                         
                                                                           
  
                                                                              
                                                                              
                                                                             
                                                        
   
@Injectable()
export class ReportDeliveryService {
  private readonly logger = new Logger(ReportDeliveryService.name);

  constructor(private readonly deliveries: ReportDeliveryRepository) {}

  async deliver(reportId: string, recipient: string, send: () => Promise<void>): Promise<DeliveryOutcome> {
    const claimed = await this.deliveries.claim(reportId, recipient);

    if (claimed === null) {
      const existing = await this.deliveries.find(reportId, recipient);

      if (existing?.state === 'sent') {
        return 'already_sent';
      }

      this.logger.log(`a delivery of ${reportId} to ${recipient} is already in flight`);
      return 'in_flight';
    }

    try {
      await send();
      await this.deliveries.markSent(reportId, recipient);

      return 'sent';
    } catch (error) {
      await this.deliveries.markFailed(reportId, recipient, describe(error));
      throw error;
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
