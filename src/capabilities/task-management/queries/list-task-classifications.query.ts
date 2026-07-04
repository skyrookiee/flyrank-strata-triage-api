import { Query } from '@nestjs/cqrs';
import type { ClassificationAttempt } from '../../ai-triage/attempts/attempt-store';

export class ListTaskClassificationsQuery extends Query<readonly ClassificationAttempt[]> {
  constructor(
    public readonly ownerId: string,
    public readonly taskId: string,
  ) {
    super();
  }
}
