import { Inject, Injectable, Logger } from '@nestjs/common';
import { appendFile, mkdir, rename, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { AI_SETTINGS } from '../../service-runtime/configuration/ai-settings';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';

export interface QuarantineRecord {
  readonly at: string;
  readonly requestId: string | null;
  readonly promptVersion: string;
  readonly model: string;
  readonly taskId: string;
  readonly inputHash: string;
  readonly input?: { readonly title: string; readonly description: string };
  readonly rawOutput: string;
  readonly failures: readonly string[];
  readonly repairCount: number;
}

const MAXIMUM_BYTES = 10 * 1024 * 1024;
const GENERATIONS = 5;

   
                                                                         
  
                                                                             
                                                                       
                                                                   
                                                
   
@Injectable()
export class QuarantineWriter {
  private readonly logger = new Logger(QuarantineWriter.name);
  private queue: Promise<void> = Promise.resolve();

  constructor(@Inject(AI_SETTINGS) private readonly settings: AiSettings) {}

  append(record: QuarantineRecord): Promise<void> {
    this.queue = this.queue
      .then(() => this.write(record))
      .catch((error) => {
        this.logger.error(`the quarantine record could not be written: ${describe(error)}`);
      });

    return this.queue;
  }

  private async write(record: QuarantineRecord): Promise<void> {
    const path = this.path();
    const written = this.settings.quarantineMode === 'full' ? record : { ...record, input: undefined };

    await mkdir(dirname(path), { recursive: true });
    await this.rotate(path);
    await appendFile(path, `${JSON.stringify(written)}\n`, 'utf8');
  }

  private path(): string {
    return this.settings.quarantinePath ?? 'logs/quarantine.jsonl';
  }

  private async rotate(path: string): Promise<void> {
    try {
      const details = await stat(path);

      if (details.size < MAXIMUM_BYTES) {
        return;
      }
    } catch {
      return;
    }

    for (let generation = GENERATIONS - 1; generation >= 1; generation -= 1) {
      try {
        await rename(`${path}.${generation}`, `${path}.${generation + 1}`);
      } catch {
                                                                 
      }
    }

    try {
      await rename(path, `${path}.1`);
    } catch (error) {
      this.logger.warn(`the quarantine log could not be rotated: ${describe(error)}`);
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
