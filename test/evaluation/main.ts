import { runHarness } from './harness';

async function main(): Promise<void> {
  const live = process.argv.slice(2).includes('--live');
  const result = await runHarness({ live });

  for (const line of result.lines) {
    console.log(line);
  }

  process.exit(result.exitCode);
}

void main();
