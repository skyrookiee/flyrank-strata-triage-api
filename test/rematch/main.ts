import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ProviderAdapter } from '../../src/capabilities/ai-triage/provider/provider-adapter';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { MIGRATION_BRIEF, REMATCH_BRIEF, REMATCH_SYSTEM_PROMPT, STACK_BRIEF } from './brief';
import { runMigrationSubject } from './migration';
import type { SubjectResult } from './rematch';
import { driveTheScenario, freePort, startService } from './runner';
import { runServiceSubject } from './service';
import { runStackSubject } from './stack';

const WORKING_DIRECTORY = join(process.cwd(), '.rematch');

const COMPARISON_FILE = join(WORKING_DIRECTORY, 'comparison.json');

function providerSettings(): AiSettings {
  const baseUrl = process.env['OPENAI_BASE_URL'];
  const apiKey = process.env['OPENAI_API_KEY'];
  const model = process.env['OPENAI_MODEL'];

  if (baseUrl === undefined || apiKey === undefined || model === undefined) {
    throw new Error('the provider is not configured: OPENAI_BASE_URL, OPENAI_API_KEY and OPENAI_MODEL are needed');
  }

  return {
    enabled: true,
    mode: 'remote',
    baseUrl,
    apiKey,
    model,
    reasoningEffort: (process.env['OPENAI_REASONING_EFFORT'] as AiSettings['reasoningEffort']) ?? undefined,
    attemptTimeoutMs: 600000,
    totalTimeoutMs: 900000,
    maxOutputTokens: 32000,
    maxInputTokens: 8000,
    maxRetries: 2,
    maxConcurrency: 1,
    rateLimitPerMinute: 20,
  };
}

interface ProviderAnswer {
  readonly text: string;
  readonly outputTokens: number;
  readonly effort: string;
}

function effortOf(): string {
  return process.env['REMATCH_REASONING_EFFORT'] ?? 'medium';
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function askTheProvider(adapter: ProviderAdapter, brief: string): Promise<ProviderAnswer> {
  const effort = effortOf();
  const answer = await adapter.complete({
    kind: 'code',
    systemPrompt: REMATCH_SYSTEM_PROMPT,
    userPrompt: brief,
    model: process.env['OPENAI_MODEL'] as string,
    reasoningEffort: effort,
    maxOutputTokens: 32000,
    timeoutMs: 600000,
  });

  return { text: answer.text, outputTokens: answer.usage.outputTokens ?? 0, effort };
}

async function askSafely(
  adapter: ProviderAdapter,
  brief: string,
  subject: string,
): Promise<{ readonly answer: ProviderAnswer } | { readonly failure: string }> {
  try {
    return { answer: await askTheProvider(adapter, brief) };
  } catch (error) {
    return { failure: `${subject}: the provider did not answer within the harness's ceiling — ${messageOf(error)}` };
  }
}

async function main(): Promise<void> {
  mkdirSync(WORKING_DIRECTORY, { recursive: true });

  const adapter = new ProviderAdapter(providerSettings());
  const run = randomUUID().slice(0, 8);
  const results: SubjectResult[] = [];
  const answers: Record<string, number> = {};

  const handBuiltPort = await freePort();
  const handBuilt = await startService(
    process.execPath,
    ['--env-file-if-exists=.env', 'dist/main.js'],
    handBuiltPort,
    { APP_PORT: String(handBuiltPort) },
    '/api/v1/health/ready',
  );

  try {
    const handBuiltAnswers = await driveTheScenario(handBuiltPort, run);

    console.log('asking the provider for the service');
    const service = await askSafely(adapter, REMATCH_BRIEF, 'the service');

    if ('failure' in service) {
      results.push({ subject: 'the service', differences: [service.failure], notes: [] });
    } else {
      answers['the service'] = service.answer.outputTokens;
      results.push(await runServiceSubject(service.answer.text, service.answer.outputTokens, run, handBuiltAnswers));
    }

    console.log('asking the provider for the migration');
    const migration = await askSafely(adapter, MIGRATION_BRIEF, 'the migration');

    if ('failure' in migration) {
      results.push({ subject: 'the migration', differences: [migration.failure], notes: [] });
    } else {
      answers['the migration'] = migration.answer.outputTokens;
      results.push(await runMigrationSubject(migration.answer.text));
    }

    console.log('asking the provider for the container');
    const stack = await askSafely(adapter, STACK_BRIEF, 'the container');

    if ('failure' in stack) {
      results.push({ subject: 'the container', differences: [stack.failure], notes: [] });
    } else {
      answers['the container'] = stack.answer.outputTokens;
      results.push(await runStackSubject(stack.answer.text, handBuiltAnswers, run));
    }
  } finally {
    handBuilt.stop();
  }

  const comparison = {
    run,
    effort: effortOf(),
    answers,
    subjects: results.map((result) => ({
      subject: result.subject,
      differences: result.differences,
      notes: result.notes,
    })),
  };

  writeFileSync(COMPARISON_FILE, `${JSON.stringify(comparison, null, 2)}\n`, 'utf8');

  console.log('');
  for (const result of results) {
    console.log(`--- ${result.subject} ---`);

    for (const note of result.notes) {
      console.log(`  . ${note}`);
    }

    console.log(`  ${result.differences.length} difference(s):`);

    for (const difference of result.differences) {
      console.log(`  * ${difference}`);
    }

    console.log('');
  }
}

void main().catch((error: unknown) => {
  console.log(`the rematch could not be run: ${messageOf(error)}`);
  process.exit(1);
});
