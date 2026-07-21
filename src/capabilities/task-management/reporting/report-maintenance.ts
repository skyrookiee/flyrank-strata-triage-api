import { Injectable, Logger } from '@nestjs/common';
import { ReportFileStore } from './report-file-store';
import { ReportRepository } from './report.repository';

export interface MaintenanceOutcome {
  readonly expired: number;
  readonly orphans: number;
}

   
                                   
  
                                                                           
                                                                           
                                                                             
                                                                            
   
@Injectable()
export class ReportMaintenance {
  private readonly logger = new Logger(ReportMaintenance.name);

  constructor(
    private readonly reports: ReportRepository,
    private readonly files: ReportFileStore,
  ) {}

     
                                                              
    
                                                                              
                                                                            
               
     
  async expire(now: Date): Promise<number> {
    const expired = await this.reports.findExpired(now);

    for (const report of expired) {
      await this.files.remove(report.id);
      await this.reports.markExpired(report.id);
    }

    if (expired.length > 0) {
      this.logger.log(`${expired.length} reports were let go`);
    }

    return expired.length;
  }

     
                                                        
     
  async reconcile(): Promise<number> {
    const held = new Set(await this.reports.allIds());
    const onDisk = await this.files.list();
    let removed = 0;

    for (const id of onDisk) {
      if (held.has(id)) {
        continue;
      }

      await this.files.remove(id);
      removed += 1;
    }

    if (removed > 0) {
      this.logger.log(`${removed} documents that no report points at were removed`);
    }

    return removed;
  }

  async run(now: Date): Promise<MaintenanceOutcome> {
    const expired = await this.expire(now);
    const orphans = await this.reconcile();

    return { expired, orphans };
  }
}
