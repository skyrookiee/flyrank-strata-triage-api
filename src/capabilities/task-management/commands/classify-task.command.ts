import { Command } from '@nestjs/cqrs';
import type { ClassificationRecord } from '../persistence/classification-application';

export class ClassifyTaskCommand extends Command<ClassificationRecord> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
  ) {
    super();
  }
}
