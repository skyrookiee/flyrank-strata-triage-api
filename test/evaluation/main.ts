import { readPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { PromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { runHarness } from './harness';

async function main(): Promise<void> {
  const arguments_ = process.argv.slice(2);
  const live = arguments_.includes('--live');
  const stub = arguments_.includes('--stub');
  const variantPath = argumentValue(arguments_, '--variant');
  let variant: PromptAsset | undefined;

  if (variantPath !== undefined) {
    try {
      variant = readPromptAsset(variantPath);
    } catch (error) {
      console.log(`the candidate prompt could not be read: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    }
  }

  const result = await runHarness({ live, stub, ...(variant === undefined ? {} : { variant }) });

  for (const line of result.lines) {
    console.log(line);
  }

  process.exit(result.exitCode);
}

function argumentValue(arguments_: readonly string[], name: string): string | undefined {
  const index = arguments_.indexOf(name);

  if (index === -1) {
    return undefined;
  }

  const value = arguments_[index + 1];

  return value === undefined || value.startsWith('--') ? undefined : value;
}

void main();
