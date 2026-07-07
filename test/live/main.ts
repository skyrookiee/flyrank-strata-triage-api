import { runLiveCheck } from './live-runner';

async function main(): Promise<void> {
  try {
    const result = await runLiveCheck();

    for (const line of result.lines) {
      console.log(line);
    }

    process.exit(result.exitCode);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

void main();
