#!/usr/bin/env node
   
                                           
  
                                                                            
                                                                          
                                                                             
  
                                                  
  
                                                                             
   
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url));

                                                                                 
function entries(count) {
  return Array.from({ length: count }, (_unused, index) => ({
    id: `${String(index).padStart(8, '0')}-0000-4000-8000-${String(index).padStart(12, '0')}`,
    status: index % 17 === 0 ? 'failed' : index % 7 === 0 ? 'repaired' : 'success',
    category: index % 3 === 0 ? 'feature' : index % 5 === 0 ? 'chore' : 'bug',
    model: index % 4 === 0 ? 'gpt-4o-mini-2026-07-01' : 'a-model',
    createdAt: new Date(Date.UTC(2026, 9, 20, 9, 0, 0) + index * 3600_000),
    inputTokens: 900 + index * 3,
    outputTokens: 120 + index,
    durationMs: 900 + index * 11,
  }));
}

const attempts = entries(90);

const report = {
  kind: 'usage',
  generatedAt: new Date('2026-10-20T12:00:00.000Z'),
  periodFrom: new Date('2026-09-20T12:00:00.000Z'),
  periodTo: new Date('2026-10-21T00:00:00.000Z'),
  reportId: '9f3a1111-2222-4333-8444-555566667777',
  owner: 'demo@example.com',
  aggregate: {
    totals: {
      attempts: attempts.length,
      succeeded: attempts.length - 6,
      repaired: 4,
      failed: 2,
      inputTokens: 121_000,
      outputTokens: 24_000,
      avgDurationMs: 1420,
      p95DurationMs: 2140,
      repairRate: 0.04,
      inputTokensPerThousand: 1344,
      outputTokensPerThousand: 266,
      totalTokensPerThousand: 1610,
    },
    previous: {
      attempts: 102,
      succeeded: 95,
      repaired: 3,
      failed: 4,
      inputTokens: 138_000,
      outputTokens: 27_000,
      avgDurationMs: 1510,
      p95DurationMs: 2260,
      repairRate: 0.03,
      inputTokensPerThousand: 1353,
      outputTokensPerThousand: 265,
      totalTokensPerThousand: 1618,
    },
    breakdown: [
      { day: '2026-10-18', attempts: 24, answered: 22, inputTokens: 12_000, outputTokens: 2_400 },
      { day: '2026-10-19', attempts: 31, answered: 29, inputTokens: 15_500, outputTokens: 3_100 },
      { day: '2026-10-20', attempts: 35, answered: 32, inputTokens: 17_500, outputTokens: 3_500 },
    ],
    topCategories: [
      { category: 'bug', attempts: 44, inputTokens: 22_000, outputTokens: 4_400 },
      { category: 'feature', attempts: 27, inputTokens: 13_500, outputTokens: 2_700 },
      { category: 'chore', attempts: 19, inputTokens: 9_500, outputTokens: 1_900 },
    ],
    entries: attempts,
    tasks: {
      tasks: 128,
      open: 41,
      inProgress: 12,
      done: 75,
      highPriority: 33,
      classified: 96,
      withADueDate: 74,
      overdue: 9,
      archived: 6,
    },
    runs: {
      runs: 54,
      completed: 47,
      failed: 5,
      running: 2,
      averageDurationMs: 8400,
      p95DurationMs: 21_200,
    },
    failingNodes: [{ nodeId: 'is-the-requirement-clear', failures: 7 }],
  },
};

async function main() {
  const renderer = await import(
    pathToFileURL(
      join(workspaceRoot, 'dist', 'capabilities', 'task-management', 'reporting', 'pdfkit-report-renderer.js'),
    ).href
  );

  const { PdfKitReportRenderer } = renderer;
  const bytes = await new PdfKitReportRenderer().render(report);
  const directory = join(workspaceRoot, 'tmp', 'reports');

  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'usage.pdf'), bytes);

  console.log(`the sample report is at tmp/reports/usage.pdf (${bytes.length} bytes)`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error('run "npm run build" first: the tool renders through the compiled service');
  process.exit(1);
}
