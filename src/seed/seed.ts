import { randomInt } from 'node:crypto';
import { DataSource } from 'typeorm';
import { readOperatorEnvironment } from '../capabilities/service-runtime/configuration/configuration';
import { buildDataSourceOptions } from '../capabilities/service-runtime/connection/data-source';
import { UserRepository } from '../capabilities/auth/accounts/user.repository';
import { PasswordService } from '../capabilities/auth/password/password.service';
import { TaskRepository } from '../capabilities/task-management/persistence/task.repository';
import { loadPromptAsset } from '../capabilities/ai-triage/prompt/prompt-asset';
import {
  DEMONSTRATION_DEFAULT_MODEL,
  DEMONSTRATION_EMAIL,
  DEMONSTRATION_TASKS,
  dueDescription,
} from './demonstration-set';

export const REQUIRED_TABLES = ['users', 'tasks', 'ai_classifications', 'job_schedules'] as const;

export const DEMONSTRATION_SCHEDULE_INTERVAL_MINUTES = 1440;

const PASSWORD_LENGTH = 24;

const PASSWORD_ALPHABET = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface SeededTask {
  readonly title: string;
  readonly status: string;
  readonly priority: string;
  readonly category: string;
  readonly classified: boolean;
  readonly dueInDays: number | null;
  readonly archived: boolean;
}

export interface SeedSummary {
  readonly email: string;
  readonly password: string;
  readonly tasks: readonly SeededTask[];
}

export function missingTables(found: readonly string[]): readonly string[] {
  return REQUIRED_TABLES.filter((name) => !found.includes(name));
}

export async function findMissingTables(dataSource: DataSource): Promise<readonly string[]> {
  const rows = await dataSource.query<{ table_name: string }[]>(
    'SELECT table_name FROM information_schema.tables WHERE table_name = ANY($1)',
    [[...REQUIRED_TABLES]],
  );

  return missingTables(rows.map((row) => row.table_name));
}

export function generatePassword(): string {
  let password = '';

  for (let index = 0; index < PASSWORD_LENGTH; index += 1) {
    password += PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)];
  }

  return password;
}

   
                                              
  
                                                                         
                                               
   
export function dueDate(now: Date, days: number | null): string | null {
  if (days === null) {
    return null;
  }

  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

   
                         
  
                                                                           
                                                                          
                                                                        
                                                                               
                 
   
export async function seedDemonstrationSet(dataSource: DataSource, model: string): Promise<SeedSummary> {
  const users = new UserRepository(dataSource);
  const tasks = new TaskRepository(dataSource);
  const passwords = new PasswordService();

  const password = generatePassword();
  const hash = await passwords.hash(password);
  const existing = await users.findByEmailAddress(DEMONSTRATION_EMAIL);
  const account =
    existing === null
      ? await users.insert(DEMONSTRATION_EMAIL, hash)
      : await users.replacePasswordHash(existing.id, hash);

                                                                      
                                                                            
                                                                       
                                  
  await dataSource.query('DELETE FROM tasks WHERE owner_id = $1', [account.id]);

  const now = new Date();
  const promptVersion = loadPromptAsset().version;

  await dataSource.transaction(async (manager) => {
    for (const demonstration of DEMONSTRATION_TASKS) {
      const task = await tasks.insert(
        {
          ownerId: account.id,
          title: demonstration.title,
          description: demonstration.description,
          status: demonstration.status,
          priority: demonstration.priority,
          category: demonstration.category,
          dueAt: dueDate(now, demonstration.dueInDays),
          now,
        },
        manager,
      );

      if (demonstration.archived) {
        await tasks.update(account.id, task.id, [{ field: 'archived', value: true }], manager);
      }

      if (demonstration.confidence === null) {
        continue;
      }

      await manager.query(
        `INSERT INTO ai_classifications (task_id, status, category, priority, confidence, reason, suggested_labels, failure_reason, model, prompt_version, provider_request_id, input_tokens, output_tokens, duration_ms, repair_count)
         VALUES ($1, 'success', $2, $3, $4, $5, $6, NULL, $7, $8, NULL, NULL, NULL, NULL, 0)`,
        [
          task.id,
          task.category,
          task.priority,
          demonstration.confidence,
          demonstration.reason,
          [...(demonstration.suggestedLabels ?? [])],
          model,
          promptVersion,
        ],
      );
    }

    await manager.query(
      `INSERT INTO job_schedules (owner_id, name, interval_minutes, next_fire_at)
       VALUES ($1, 'report', $2, now() + interval '1 minute')
       ON CONFLICT (owner_id, name) DO UPDATE
          SET interval_minutes = EXCLUDED.interval_minutes, next_fire_at = EXCLUDED.next_fire_at`,
      [account.id, DEMONSTRATION_SCHEDULE_INTERVAL_MINUTES],
    );
  });

  return {
    email: DEMONSTRATION_EMAIL,
    password,
    tasks: DEMONSTRATION_TASKS.map((task) => ({
      title: task.title,
      status: task.status,
      priority: task.priority,
      category: task.category,
      classified: task.confidence !== null,
      dueInDays: task.dueInDays,
      archived: task.archived,
    })),
  };
}

export function formatSummary(summary: SeedSummary): readonly string[] {
  const lines = [summary.email, summary.password, String(summary.tasks.length)];

  for (const task of summary.tasks) {
    lines.push(
      `${task.title} | ${task.status} | ${task.priority} | ${task.category} | ${task.classified ? 'yes' : 'no'} | ${dueDescription(task.dueInDays)} | ${task.archived ? 'put away' : 'in hand'}`,
    );
  }

  lines.push(
    `schedule | report | ${DEMONSTRATION_SCHEDULE_INTERVAL_MINUTES} minutes | the first fire is a minute away`,
  );

  return lines;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runSeed(): Promise<readonly string[]> {
  return withSeededDatabase(async (dataSource, model) => {
    const summary = await seedDemonstrationSet(dataSource, model);

    return formatSummary(summary);
  });
}

export async function demonstrationSetIsPresent(dataSource: DataSource): Promise<boolean> {
  const users = new UserRepository(dataSource);

  return (await users.findByEmailAddress(DEMONSTRATION_EMAIL)) !== null;
}

export async function runSeedIfAbsent(): Promise<readonly string[]> {
  return withSeededDatabase(async (dataSource, model) => {
    if (await demonstrationSetIsPresent(dataSource)) {
      return ['the demonstration set is already there; nothing was written'];
    }

    const summary = await seedDemonstrationSet(dataSource, model);

    return formatSummary(summary);
  });
}

async function withSeededDatabase(
  work: (dataSource: DataSource, model: string) => Promise<readonly string[]>,
): Promise<readonly string[]> {
  const environment = readOperatorEnvironment();

  if (environment.nodeEnv === 'production') {
    throw new Error('the seed refuses to run with NODE_ENV=production');
  }

  const dataSource = new DataSource(buildDataSourceOptions(environment.database));

  try {
    await dataSource.initialize();
  } catch (error) {
    throw new Error(
      `the database could not be reached: ${describe(error)}. The seed reads DATABASE_HOST, DATABASE_PORT, DATABASE_NAME, DATABASE_USER and DATABASE_PASSWORD`,
    );
  }

  try {
    const missing = await findMissingTables(dataSource);

    if (missing.length > 0) {
      throw new Error(`the table ${missing.join(', ')} is missing. Run npm run migration:run before the seed.`);
    }

    return await work(dataSource, environment.model ?? DEMONSTRATION_DEFAULT_MODEL);
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}
