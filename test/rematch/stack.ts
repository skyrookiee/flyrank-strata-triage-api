import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extractTheFile, compare } from './rematch';
import type { SubjectResult } from './rematch';
import { driveTheScenario, freePort } from './runner';
import type { Answer } from './rematch';

const WORKING_DIRECTORY = join(process.cwd(), '.rematch');

const DOCKERFILE = join(WORKING_DIRECTORY, 'stack', 'Dockerfile');

const IMAGE = 'strata-rematch:generated';

const CONTAINER = 'strata-rematch-generated';

const READINESS_TIMEOUT_MS = 180000;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function command(name: string, arguments_: readonly string[]): { readonly code: number; readonly output: string } {
  const result = spawnSync(name, [...arguments_], { cwd: process.cwd(), encoding: 'utf8' });

  return {
    code: result.status ?? 1,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim(),
  };
}

function tail(output: string, lines: number): string {
  return output.split('\n').slice(-lines).join('\n');
}

function containerEnvironment(port: number): Record<string, string> {
  const password = process.env['DATABASE_PASSWORD'] ?? 'a-test-password';

  return {
    APP_PORT: String(port),
    NODE_ENV: 'production',
    LOG_LEVEL: process.env['LOG_LEVEL'] ?? 'info',
    DATABASE_HOST: '127.0.0.1',
    DATABASE_PORT: '5432',
    DATABASE_NAME: process.env['DATABASE_NAME'] ?? 'strata',
    DATABASE_USER: process.env['DATABASE_USER'] ?? 'strata',
    DATABASE_PASSWORD: password,
    POSTGRES_USER: process.env['DATABASE_USER'] ?? 'strata',
    POSTGRES_PASSWORD: password,
    POSTGRES_DB: process.env['DATABASE_NAME'] ?? 'strata',
    PGDATA: '/var/lib/postgresql/data',
    JWT_SECRET: process.env['JWT_SECRET'] ?? 'a-secret-for-the-rematch-only',
    ...(process.env['OPENAI_BASE_URL'] === undefined ? {} : { OPENAI_BASE_URL: process.env['OPENAI_BASE_URL'] }),
    ...(process.env['OPENAI_API_KEY'] === undefined ? {} : { OPENAI_API_KEY: process.env['OPENAI_API_KEY'] }),
    ...(process.env['OPENAI_MODEL'] === undefined ? {} : { OPENAI_MODEL: process.env['OPENAI_MODEL'] }),
    ...(process.env['OPENAI_REASONING_EFFORT'] === undefined
      ? {}
      : { OPENAI_REASONING_EFFORT: process.env['OPENAI_REASONING_EFFORT'] }),
    AI_ENABLED: 'true',
    AI_MAX_OUTPUT_TOKENS: process.env['AI_MAX_OUTPUT_TOKENS'] ?? '4000',
    AI_MAX_INPUT_TOKENS: process.env['AI_MAX_INPUT_TOKENS'] ?? '8000',
  };
}

async function waitForReadiness(port: number): Promise<boolean> {
  const deadline = Date.now() + READINESS_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      const answer = await fetch(`http://127.0.0.1:${port}/api/v1/health/ready`);
      await answer.text();

      return true;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  return false;
}

export async function runStackSubject(
  answer: string,
  handBuiltAnswers: readonly Answer[],
  run: string,
): Promise<SubjectResult> {
  const notes: string[] = [];
  mkdirSync(join(WORKING_DIRECTORY, 'stack'), { recursive: true });

  const definition = extractTheFile(answer);
  writeFileSync(DOCKERFILE, definition, 'utf8');
  notes.push(`the container definition is ${definition.length} characters long`);

  const built = command('docker', ['build', '--file', DOCKERFILE, '--tag', IMAGE, '.']);

  if (built.code !== 0) {
    return {
      subject: 'the container',
      differences: [`the generated image did not build: ${tail(built.output, 8)}`],
      notes,
    };
  }

  notes.push('the generated image was built');

  const port = await freePort();
  const environment = containerEnvironment(port);
  const arguments_ = [
    'run',
    '--detach',
    '--name',
    CONTAINER,
    '--publish',
    `${port}:${port}`,
    ...Object.entries(environment).flatMap(([name, value]) => ['--env', `${name}=${value}`]),
    IMAGE,
  ];

  const started = command('docker', arguments_);

  if (started.code !== 0) {
    return {
      subject: 'the container',
      differences: [`the generated container did not start: ${tail(started.output, 8)}`],
      notes,
    };
  }

  notes.push(`the generated container was started on port ${port}`);

  try {
    const ready = await waitForReadiness(port);

    if (!ready) {
      const logs = command('docker', ['logs', '--tail', '30', CONTAINER]);

      return {
        subject: 'the container',
        differences: [`the generated container never answered: ${tail(logs.output, 12)}`],
        notes,
      };
    }

    notes.push('the generated container answered');

    const generatedAnswers = await driveTheScenario(port, run);
    const differences = compare(generatedAnswers, handBuiltAnswers, 'the generated container');

    return { subject: 'the container', differences, notes };
  } catch (error) {
    return {
      subject: 'the container',
      differences: [`the generated container could not be driven through the scenario: ${messageOf(error)}`],
      notes,
    };
  } finally {
    command('docker', ['rm', '--force', CONTAINER]);
    notes.push('the generated container was removed');
  }
}
