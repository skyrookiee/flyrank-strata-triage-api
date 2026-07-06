import { Command } from '@nestjs/cqrs';
import type { ClassificationOverride } from '../classification-request';
import type { ClassificationRecord } from '../persistence/classification-application';

export class ClassifyTaskCommand extends Command<ClassificationRecord> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
    public readonly textOverride: ClassificationOverride = {},
  ) {
    super();
  }
}
