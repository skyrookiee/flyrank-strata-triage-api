import { Inject, Injectable } from '@nestjs/common';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONFIGURATION } from '../../service-runtime/configuration/configuration.module';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';

@Injectable()
export class ReportFileStore {
  constructor(@Inject(CONFIGURATION) private readonly configuration: ServiceConfiguration) {}

  pathFor(reportId: string): string {
    return join(this.configuration.reporting.storagePath, `${reportId}.pdf`);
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
}
