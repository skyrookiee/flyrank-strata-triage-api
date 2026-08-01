import { Inject, Injectable } from '@nestjs/common';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';

@Injectable()
export class ReportFileStore {
  constructor(@Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration) {}

  pathFor(reportId: string): string {
    return resolve(this.configuration.reporting.storagePath, `${reportId}.pdf`);
  }

     
                                          
    
                                                                             
                                                                            
                                                                           
                     
     
  async sizeOf(reportId: string): Promise<number> {
    return (await stat(this.pathFor(reportId))).size;
  }

  async write(reportId: string, document: Buffer): Promise<string> {
    await mkdir(this.configuration.reporting.storagePath, { recursive: true });

    const path = this.pathFor(reportId);
    await writeFile(path, document);

    return path;
  }

  async read(reportId: string): Promise<Buffer> {
    return readFile(this.pathFor(reportId));
  }

  async exists(reportId: string): Promise<boolean> {
    try {
      await stat(this.pathFor(reportId));
      return true;
    } catch {
      return false;
    }
  }

  async remove(reportId: string): Promise<void> {
    await rm(this.pathFor(reportId), { force: true });
  }

     
                                        
    
                                                                             
                                                                            
                       
     
  async list(): Promise<readonly string[]> {
    let names: string[];

    try {
      names = await readdir(this.configuration.reporting.storagePath);
    } catch {
      return [];
    }

    return names.filter((name) => name.endsWith('.pdf')).map((name) => name.slice(0, -'.pdf'.length));
  }
}
