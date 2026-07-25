import type { TaskCategory, TaskPriority, TaskStatus } from '../capabilities/task-management/domain/task-values';

export const DEMONSTRATION_EMAIL = 'demo@example.com';

export const DEMONSTRATION_DEFAULT_MODEL = 'seeded';

export interface DemonstrationTask {
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly priority: TaskPriority;
  readonly category: TaskCategory;
  readonly confidence: number | null;
  readonly reason: string | null;
  readonly suggestedLabels: readonly string[] | null;
                                                                               
  readonly dueInDays: number | null;
  readonly archived: boolean;
}

   
                                
  
                                                                         
                                               
   
export function dueDescription(days: number | null): string {
  if (days === null) {
    return 'no date';
  }

  if (days < 0) {
    return days === -1 ? '1 day ago' : `${-days} days ago`;
  }

  return days === 1 ? 'in 1 day' : `in ${days} days`;
}

export const DEMONSTRATION_TASKS: readonly DemonstrationTask[] = [
  {
    title: 'Checkout returns 500 on empty cart',
    description:
      'Reproduced on staging after the Friday payment deploy. The cart totals endpoint returns null for zero-item carts.',
    status: 'open',
    priority: 'high',
    category: 'bug',
    confidence: 0.92,
    reason: 'The cart totals endpoint returns null for zero-item carts, which the payment deploy introduced.',
    suggestedLabels: ['payments', 'checkout'],
    dueInDays: -2,
    archived: false,
  },
  {
    title: 'Add SSO login with SAML',
    description: 'The identity provider issues a signed assertion and the service must exchange it for a session.',
    status: 'in_progress',
    priority: 'medium',
    category: 'feature',
    confidence: 0.85,
    reason: 'The service has no route that exchanges a signed assertion for a session.',
    suggestedLabels: ['authentication', 'sso'],
    dueInDays: 5,
    archived: false,
  },
  {
    title: 'Upgrade the PostgreSQL driver to 4.x',
    description: 'The driver is behind and the adapter needs a compatibility check before the upgrade.',
    status: 'open',
    priority: 'low',
    category: 'chore',
    confidence: 0.78,
    reason: 'The driver is two majors behind and its statements have not been checked against 4.x.',
    suggestedLabels: ['dependencies', 'database'],
    dueInDays: null,
    archived: false,
  },
  {
    title: 'Evaluate vector search for the task index',
    description:
      'A spike to decide whether a vector index would answer the listing question better than a substring match.',
    status: 'open',
    priority: 'low',
    category: 'research',
    confidence: null,
    reason: null,
    suggestedLabels: null,
    dueInDays: null,
    archived: false,
  },
  {
    title: 'Move the billing service to the new gateway',
    description: 'The migration is planned for the next release window and needs a rollback plan.',
    status: 'done',
    priority: 'high',
    category: 'other',
    confidence: null,
    reason: null,
    suggestedLabels: null,
    dueInDays: -14,
    archived: false,
  },
  {
    title: 'Flaky test in the payments suite',
    description: 'The test fails on roughly one run in five and the cause has not been identified.',
    status: 'in_progress',
    priority: 'medium',
    category: 'bug',
    confidence: null,
    reason: null,
    suggestedLabels: null,
    dueInDays: 1,
    archived: false,
  },
  {
    title: 'Document the runbook for new operators',
    description: 'The runbook exists but assumes knowledge of the deployment.',
    status: 'open',
    priority: 'low',
    category: 'chore',
    confidence: null,
    reason: null,
    suggestedLabels: null,
    dueInDays: null,
    archived: true,
  },
  {
    title: 'Investigate slow task listing',
    description: 'The listing is reported as slow by two callers; the cause is not yet known.',
    status: 'open',
    priority: 'medium',
    category: 'research',
    confidence: null,
    reason: null,
    suggestedLabels: null,
    dueInDays: 9,
    archived: false,
  },
];
