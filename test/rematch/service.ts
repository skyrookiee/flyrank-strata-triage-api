import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compare, extractTheFile } from './rematch';
import type { Answer, SubjectResult } from './rematch';
import { driveTheScenario, freePort, startService } from './runner';

const WORKING_DIRECTORY = join(process.cwd(), '.rematch');

const GENERATED_FILE = join(WORKING_DIRECTORY, 'server.js');

export async function runServiceSubject(
  answer: string,
  outputTokens: number,
  run: string,
  handBuiltAnswers: readonly Answer[],
): Promise<SubjectResult> {
  const notes: string[] = [];

  mkdirSync(WORKING_DIRECTORY, { recursive: true });

  writeFileSync(GENERATED_FILE, extractTheFile(answer), 'utf8');
  notes.push(`the answer is ${answer.length} characters and ${outputTokens} output tokens`);

  const generatedPort = await freePort();
  const generated = await startService(
    process.execPath,
    [GENERATED_FILE],
    generatedPort,
    { PORT: String(generatedPort) },
    '/api/v1/tasks',
  );
  notes.push(`the generated service answered on port ${generatedPort}`);

  try {
    const generatedAnswers = await driveTheScenario(generatedPort, run);
    const differences = compare(generatedAnswers, handBuiltAnswers);

    notes.push(`${generatedAnswers.length} steps were driven through each service`);

    return { subject: 'the service', differences, notes };
  } finally {
    generated.stop();
  }
}
