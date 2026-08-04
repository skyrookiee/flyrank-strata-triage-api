import { randomInt } from 'node:crypto';
import { DataSource } from 'typeorm';
import { readOperatorEnvironment } from '../capabilities/service-runtime/configuration/configuration';
import { buildDataSourceOptions } from '../capabilities/service-runtime/connection/data-source';
import { UserRepository } from '../capabilities/auth/accounts/user.repository';
import { PasswordService } from '../capabilities/auth/password/password.service';
import { loadPromptAsset } from '../capabilities/ai-triage/prompt/prompt-asset';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../capabilities/task-management/domain/task-values';
import { DEFAULT_REPORT_DATASET_SIZE } from './report-count';
import { generatePassword } from './seed';

export const REPORT_DATASET_EMAIL = 'report-demo@example.com';
export const REPORT_DATASET_SIZE = DEFAULT_REPORT_DATASET_SIZE;

const TITLES = [
  'Checkout returns 500 on an empty cart',
  'Add a saved-view filter to the task board',
  'Rename the logo in the footer',
  'The report download link expires early',
  'Users cannot reset a forgotten password',
  'Slow task listing on a large account',
  'A scheduled report fires twice',
  'Add pagination to the workflow list',
  'The AI answer ignores the description',
  'Old reports are never removed',
  'A task title with braces crashes classification',
  'The queue depth metric is missing',
];

export interface ReportDatasetSummary {
  readonly email: string;
  readonly password: string;
  readonly tasks: number;
  readonly attempts: number;
}

   
                                       
  
                                                                           
                                                                           
                                                                             
                                                                               
                                                                                
                                                                              
                                           
   
export async function seedReportDataset(
  dataSource: DataSource,
  size: number = DEFAULT_REPORT_DATASET_SIZE,
): Promise<ReportDatasetSummary> {
  const users = new UserRepository(dataSource);
  const passwords = new PasswordService();
  const password = generatePassword();
  const hash = await passwords.hash(password);
  const existing = await users.findByEmailAddress(REPORT_DATASET_EMAIL);
  const account =
    existing === null
      ? await users.insert(REPORT_DATASET_EMAIL, hash)
      : await users.replacePasswordHash(existing.id, hash);

  const promptVersion = loadPromptAsset().version;
  const now = Date.now();

  await dataSource.query('DELETE FROM tasks WHERE owner_id = $1', [account.id]);

  await dataSource.transaction(async (manager) => {
    for (let index = 0; index < size; index += 1) {
      const category = TASK_CATEGORIES[index % TASK_CATEGORIES.length] ?? 'other';
      const priority = TASK_PRIORITIES[index % TASK_PRIORITIES.length] ?? 'medium';
      const day = index % 30;
      const created = new Date(now - day * 24 * 60 * 60 * 1000 - randomInt(0, 8) * 60 * 60 * 1000);
      const status = index % 7 === 0 ? 'in_progress' : index % 3 === 0 ? 'done' : 'open';
      const completedAt = status === 'done' ? new Date(created.getTime() + 2 * 60 * 60 * 1000) : null;
      const rows = await manager.query<{ id: string }[]>(
        `INSERT INTO tasks (owner_id, title, description, status, priority, category, created_at, updated_at, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7, $8)
         RETURNING id`,
        [
          account.id,
          `${TITLES[index % TITLES.length] ?? 'A task'} (${index + 1})`,
          'A task of the report demonstration set, written to give the aggregate something to count.',
          status,
          priority,
          category,
          created,
          completedAt,
        ],
      );
      const taskId = rows[0]?.id;

      if (taskId === undefined) {
        throw new Error('the database returned no row for the report dataset task');
      }

      const attemptDay = new Date(Math.min(now - 1000, created.getTime() + 30 * 60 * 1000));
      const failed = index > 0 && index % 11 === 0;
      const repaired = !failed && index % 5 === 0;
      const attemptStatus = failed ? 'failed' : repaired ? 'repaired' : 'success';

      await manager.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, suggested_labels, failure_reason, model, prompt_version, input_tokens, output_tokens, duration_ms, repair_count, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'report-demo', $9, $10, $11, $12, $13, $14)`,
        [
          taskId,
          attemptStatus,
          failed ? null : category,
          failed ? null : priority,
          failed ? null : 0.83,
          failed ? null : `The task is a ${category} that matters at ${priority} priority.`,
          failed ? [] : ['report', category],
          failed ? 'unavailable' : null,
          promptVersion,
          900 + index * 7,
          60 + (index % 9) * 5,
          180 + (index % 23) * 40,
          repaired ? 1 : 0,
          attemptDay,
        ],
      );
    }
  });

  return {
    email: REPORT_DATASET_EMAIL,
    password,
    tasks: size,
    attempts: size,
  };
}

export async function runReportSeed(size: number = DEFAULT_REPORT_DATASET_SIZE): Promise<readonly string[]> {
  const environment = readOperatorEnvironment();

  if (environment.nodeEnv === 'production') {
    throw new Error('the report seed refuses to run with NODE_ENV=production');
  }

  const dataSource = new DataSource(buildDataSourceOptions(environment.database));

  try {
    await dataSource.initialize();
  } catch (error) {
    throw new Error(`the database could not be reached: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    const summary = await seedReportDataset(dataSource, size);

    return [
      `the report dataset is written for ${summary.email}`,
      `the password is ${summary.password}`,
      `tasks=${summary.tasks} attempts=${summary.attempts} days=30`,
      'run it again to replace the set with the same count',
    ];
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}
