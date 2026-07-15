import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { UsageCounts } from '../../src/capabilities/ai-triage/attempts/attempt-mapping';
import { repairRate, toUsageTotals, tokensPerThousand } from '../../src/capabilities/ai-triage/usage/usage-totals';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const triageRoot = join(workspaceRoot, 'src', 'capabilities', 'ai-triage');

const THE_COUNTS = /readonly p95DurationMs: number;/;

const COUNTS: UsageCounts = {
  attempts: 10,
  succeeded: 8,
  repaired: 1,
  failed: 1,
  inputTokens: 100,
  outputTokens: 40,
  avgDurationMs: 120,
  p95DurationMs: 300,
};

const THE_FOUR = ['repairRate', 'inputTokensPerThousand', 'outputTokensPerThousand', 'totalTokensPerThousand'];

function capabilityFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...capabilityFiles(path));
    } else if (entry.name.endsWith('.ts')) {
      found.push(path);
    }
  }

  return found;
}

describe('the usage totals are the counts', () => {
  it('declares the counts once, in the file that holds them', () => {
    const files = capabilityFiles(triageRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const holders = files.filter((file) => THE_COUNTS.test(sources.get(file) ?? ''));

    expect(holders.map((file) => relative(workspaceRoot, file))).toEqual([
      relative(workspaceRoot, join(triageRoot, 'attempts', 'attempt-mapping.ts')),
    ]);
  });

  it('carries every count the aggregate holds', () => {
    const totals = toUsageTotals(COUNTS);

    expect(totals.attempts).toBe(COUNTS.attempts);
    expect(totals.succeeded).toBe(COUNTS.succeeded);
    expect(totals.repaired).toBe(COUNTS.repaired);
    expect(totals.failed).toBe(COUNTS.failed);
    expect(totals.inputTokens).toBe(COUNTS.inputTokens);
    expect(totals.outputTokens).toBe(COUNTS.outputTokens);
    expect(totals.avgDurationMs).toBe(COUNTS.avgDurationMs);
    expect(totals.p95DurationMs).toBe(COUNTS.p95DurationMs);
  });

  it('adds the four the contract names', () => {
    const totals = toUsageTotals(COUNTS);

    expect(totals.repairRate).toBe(repairRate(COUNTS.succeeded, COUNTS.repaired));
    expect(totals.inputTokensPerThousand).toBe(tokensPerThousand(COUNTS.inputTokens, COUNTS.attempts));
    expect(totals.outputTokensPerThousand).toBe(tokensPerThousand(COUNTS.outputTokens, COUNTS.attempts));
    expect(totals.totalTokensPerThousand).toBe(
      tokensPerThousand(COUNTS.inputTokens + COUNTS.outputTokens, COUNTS.attempts),
    );
  });

  it('adds nothing but the four figures to the counts', () => {
    const totals = toUsageTotals(COUNTS);
    const added = Object.keys(totals).filter((member) => !(member in COUNTS));

    expect(added).toEqual(THE_FOUR);
  });
});
