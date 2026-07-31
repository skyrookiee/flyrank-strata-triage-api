import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import { StubProvider } from '../../src/capabilities/ai-triage/provider/stub-provider';
import type { ClassificationOutcome } from '../../src/capabilities/ai-triage/classification/classification-outcome';
import { BOUNDED_PROVIDER_PORT, BoundedProvider } from '../../src/capabilities/ai-triage/limits/bounded-provider';
import { ConcurrencyCeiling } from '../../src/capabilities/ai-triage/limits/concurrency-ceiling';
import { ProviderAdapter } from '../../src/capabilities/ai-triage/provider/provider-adapter';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort } from '../../src/capabilities/ai-triage/provider/provider-port';
import { PROMPT_ASSET, loadPromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { PromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { AI_SETTINGS } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import type { AiSettings, ReasoningEffort } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { CONFIGURATION_DEFAULTS } from '../../src/capabilities/service-runtime/configuration/configuration-defaults';
import { environmentSchema } from '../../src/capabilities/service-runtime/configuration/configuration.schema';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { FixtureSetError, loadFixtureSet } from './fixture-loader';
import type { EvaluationFixture } from './fixture-loader';
import { compareReports, scoreRun } from './scoring';
import type { EvaluationReport, FixtureOutcome, GroupMetrics, GroupMovement, Movement } from './scoring';

@Module({
  providers: [
    {
      provide: AI_SETTINGS,
      useFactory: () => providerSettings(),
    },
    {
      provide: PROVIDER_PORT,
      useFactory: (settings: AiSettings) => new ProviderAdapter(settings),
      inject: [AI_SETTINGS],
    },
    {
      provide: BOUNDED_PROVIDER_PORT,
      useFactory: (port: ProviderPort, settings: AiSettings) =>
        new BoundedProvider(port, new ConcurrencyCeiling(settings.maxConcurrency)),
      inject: [PROVIDER_PORT, AI_SETTINGS],
    },
    {
      provide: PROMPT_ASSET,
      useFactory: () => loadPromptAsset(),
    },
    {
      provide: ClassificationOperation,
      useFactory: (provider: ProviderPort, asset: PromptAsset, settings: AiSettings) =>
        new ClassificationOperation(provider, asset, settings),
      inject: [BOUNDED_PROVIDER_PORT, PROMPT_ASSET, AI_SETTINGS],
    },
  ],
  exports: [ClassificationOperation],
})
class EvaluationModule {}

export interface HarnessOptions {
  readonly live: boolean;
     
                                                        
    
                                                                      
                                                                       
                                                                          
                                                     
     
  readonly stub?: boolean;
  readonly provider?: ProviderPort;
  readonly fixtures?: EvaluationFixture[];
  readonly reportDirectory?: string;
  readonly variant?: PromptAsset;
}

export interface HarnessResult {
  readonly exitCode: number;
  readonly lines: string[];
  readonly report: EvaluationReport | null;
  readonly reportPath: string | null;
  readonly movement: Movement | null;
  readonly variantReportPath: string | null;
}

const REFUSAL = 'the evaluation harness spends provider calls; run it with --live to measure the provider';

const providerSchema = environmentSchema.pick({
  OPENAI_BASE_URL: true,
  OPENAI_API_KEY: true,
  OPENAI_MODEL: true,
  OPENAI_REASONING_EFFORT: true,
});

class ProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderConfigurationError';
  }
}

   
                                              
  
                                                                            
                                                                          
                                                                         
                                                                      
                     
   
async function runAgainstTheLocalProvider(options: HarnessOptions): Promise<HarnessResult> {
  const fixtures = options.fixtures ?? loadFixtureSet(defaultFixturePath());
  const asset = loadPromptAsset();
  const settings = stubSettings();
  const { outcomes } = await measure(asset, settings, fixtures, new StubProvider());
  const moment = new Date();

  const report = scoreRun(fixtures, outcomes, {
    model: settings.model ?? '',
    promptVersion: asset.version,
    recordedAt: moment.toISOString(),
  });

  const reportDirectory = options.reportDirectory ?? defaultReportDirectory();
  mkdirSync(reportDirectory, { recursive: true });

  const reportPath = join(reportDirectory, `${report.promptVersion}-stub-${fileTimestamp(moment)}.json`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const lines = [
    'the measurement was made against the local provider: no provider call was spent',
    `the cases: ${report.groups.overall?.count ?? 0}`,
    `the prompt: ${report.promptVersion}`,
    `report: ${reportPath}`,
    'the score of this measurement says nothing about the model; the measurement that does is the one made with --live',
  ];

  return { exitCode: 0, lines, report, reportPath, movement: null, variantReportPath: null };
}

   
                                      
  
                                                                          
                                                                       
          
   
function stubSettings(): AiSettings {
  return Object.freeze({
    enabled: true,
    mode: 'stub',
    baseUrl: undefined,
    apiKey: undefined,
    model: 'the local provider',
    reasoningEffort: undefined,
    attemptTimeoutMs: Number(CONFIGURATION_DEFAULTS.AI_ATTEMPT_TIMEOUT_MS),
    totalTimeoutMs: Number(CONFIGURATION_DEFAULTS.AI_TOTAL_TIMEOUT_MS),
    maxOutputTokens: Number(CONFIGURATION_DEFAULTS.AI_MAX_OUTPUT_TOKENS),
    maxInputTokens: Number(CONFIGURATION_DEFAULTS.AI_MAX_INPUT_TOKENS),
    maxRetries: Number(CONFIGURATION_DEFAULTS.AI_MAX_RETRIES),
    maxConcurrency: Number(CONFIGURATION_DEFAULTS.AI_MAX_CONCURRENCY),
    rateLimitPerMinute: Number(CONFIGURATION_DEFAULTS.AI_RATE_LIMIT_PER_MINUTE),
  });
}

function providerSettings(): AiSettings {
  const parsed = providerSchema.safeParse(process.env);

  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${String(issue.path[0])}: ${issue.message}`).join('\n');

    throw new ProviderConfigurationError(message);
  }

  const baseUrl = parsed.data.OPENAI_BASE_URL;
  const apiKey = parsed.data.OPENAI_API_KEY;
  const model = parsed.data.OPENAI_MODEL;

  if (baseUrl === undefined) {
    throw new ProviderConfigurationError('OPENAI_BASE_URL: is required while the AI capability is enabled');
  }
  if (apiKey === undefined || apiKey === '') {
    throw new ProviderConfigurationError('OPENAI_API_KEY: is required while the AI capability is enabled');
  }
  if (model === undefined) {
    throw new ProviderConfigurationError('OPENAI_MODEL: is required while the AI capability is enabled');
  }

  const reasoningEffort: ReasoningEffort | undefined = parsed.data.OPENAI_REASONING_EFFORT;

  return Object.freeze({
    enabled: true,
    mode: 'remote',
    baseUrl,
    apiKey,
    model,
    reasoningEffort,
    attemptTimeoutMs: Number(CONFIGURATION_DEFAULTS.AI_ATTEMPT_TIMEOUT_MS),
    totalTimeoutMs: Number(CONFIGURATION_DEFAULTS.AI_TOTAL_TIMEOUT_MS),
    maxOutputTokens: Number(CONFIGURATION_DEFAULTS.AI_MAX_OUTPUT_TOKENS),
    maxInputTokens: Number(CONFIGURATION_DEFAULTS.AI_MAX_INPUT_TOKENS),
    maxRetries: Number(CONFIGURATION_DEFAULTS.AI_MAX_RETRIES),
    maxConcurrency: Number(CONFIGURATION_DEFAULTS.AI_MAX_CONCURRENCY),
    rateLimitPerMinute: Number(CONFIGURATION_DEFAULTS.AI_RATE_LIMIT_PER_MINUTE),
  });
}

function repositoryRoot(): string {
  let current = __dirname;

  for (;;) {
    if (existsSync(join(current, 'package.json'))) {
      return current;
    }

    const parent = dirname(current);

    if (parent === current) {
      throw new Error(`no package manifest was found above "${__dirname}"`);
    }

    current = parent;
  }
}

function defaultFixturePath(): string {
  return join(repositoryRoot(), 'test', 'evaluation', 'fixtures.json');
}

function defaultReportDirectory(): string {
  return join(repositoryRoot(), 'test', 'evaluation', 'reports');
}

function fileTimestamp(moment: Date): string {
  return moment.toISOString().replace(/[:.]/g, '-');
}

function toOutcome(fixture: EvaluationFixture, outcome: ClassificationOutcome): FixtureOutcome {
  if (outcome.status === 'failed') {
    return {
      id: fixture.id,
      status: 'failed',
      category: null,
      priority: null,
      confidence: null,
      repairCount: outcome.repairCount,
      failureReason: outcome.failureClass,
      elapsedMs: outcome.durationMs,
    };
  }

  return {
    id: fixture.id,
    status: outcome.status,
    category: outcome.result.category,
    priority: outcome.result.priority,
    confidence: outcome.result.confidence,
    repairCount: outcome.repairCount,
    failureReason: null,
    elapsedMs: outcome.durationMs,
  };
}

function formatMeasures(name: string, measures: GroupMetrics): string {
  const accuracy = (value: number | null): string => (value === null ? 'not measured' : value.toFixed(2));

  return [
    `  ${name.padEnd(13)}`,
    `fixtures ${measures.count}`,
    `answered ${measures.answered}`,
    `category ${accuracy(measures.categoryAccuracy)}`,
    `priority ${accuracy(measures.priorityAccuracy)}`,
    `combined ${accuracy(measures.combinedAccuracy)}`,
    `repair rate ${measures.repairRate.toFixed(2)}`,
    `mean latency ${measures.meanLatencyMs.toFixed(2)} ms`,
    `confidence on the right answers ${measures.meanConfidenceCorrect.toFixed(2)}`,
    `confidence on the wrong answers ${measures.meanConfidenceIncorrect.toFixed(2)}`,
  ].join('  ');
}

function formatFigure(value: number | null): string {
  if (value === null) {
    return 'not measured';
  }

  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;
}

function formatMovement(name: string, movement: GroupMovement): string {
  return [
    `  ${name.padEnd(13)}`,
    `category ${formatFigure(movement.category)}`,
    `priority ${formatFigure(movement.priority)}`,
    `combined ${formatFigure(movement.combined)}`,
  ].join('  ');
}

async function measure(
  asset: PromptAsset,
  settings: AiSettings,
  fixtures: readonly EvaluationFixture[],
  provider: ProviderPort | undefined,
): Promise<{ outcomes: FixtureOutcome[]; answers: Map<string, string> }> {
  const builder = Test.createTestingModule({ imports: [EvaluationModule] });

  builder.overrideProvider(AI_SETTINGS).useValue(settings);
  builder.overrideProvider(PROMPT_ASSET).useValue(asset);

  if (provider !== undefined) {
    builder.overrideProvider(PROVIDER_PORT).useValue(provider);
  }

  const testingModule = await builder.compile();
  const operation = testingModule.get(ClassificationOperation);
  const outcomes: FixtureOutcome[] = [];
  const answers = new Map<string, string>();

  try {
    for (const fixture of fixtures) {
      try {
        const outcome = await operation.classify({
          title: fixture.title,
          description: fixture.description,
          permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
        });

        outcomes.push(toOutcome(fixture, outcome));

        if (outcome.status !== 'failed') {
          answers.set(fixture.id, outcome.result.reason);
        }
      } catch (error) {
        outcomes.push({
          id: fixture.id,
          status: 'failed',
          category: null,
          priority: null,
          confidence: null,
          repairCount: 0,
          failureReason: error instanceof Error ? error.name : 'unknown failure',
          elapsedMs: 0,
        });
      }
    }
  } finally {
    await testingModule.close();
  }

  return { outcomes, answers };
}

export async function runHarness(options: HarnessOptions): Promise<HarnessResult> {
  if (!options.live && options.stub !== true) {
    return { exitCode: 1, lines: [REFUSAL], report: null, reportPath: null, movement: null, variantReportPath: null };
  }

  if (options.stub === true) {
    return runAgainstTheLocalProvider(options);
  }

  let fixtures: EvaluationFixture[];

  try {
    fixtures = options.fixtures ?? loadFixtureSet(defaultFixturePath());
  } catch (error) {
    return {
      exitCode: 1,
      lines: [error instanceof FixtureSetError ? error.message : String(error)],
      report: null,
      reportPath: null,
      movement: null,
      variantReportPath: null,
    };
  }

  let settings: AiSettings;

  try {
    settings = providerSettings();
  } catch (error) {
    return {
      exitCode: 1,
      lines: [error instanceof Error ? error.message : String(error)],
      report: null,
      reportPath: null,
      movement: null,
      variantReportPath: null,
    };
  }

  const asset = loadPromptAsset();
  const { outcomes, answers } = await measure(asset, settings, fixtures, options.provider);

  const moment = new Date();
  const report = scoreRun(fixtures, outcomes, {
    model: settings.model ?? '',
    promptVersion: asset.version,
    recordedAt: moment.toISOString(),
  });

  const reportDirectory = options.reportDirectory ?? defaultReportDirectory();
  mkdirSync(reportDirectory, { recursive: true });

  const reportPath = join(reportDirectory, `${report.promptVersion}-${fileTimestamp(moment)}.json`);
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const lines: string[] = [
    'Strata evaluation',
    `  model          ${report.model}`,
    `  prompt version ${report.promptVersion}`,
    `  recorded at    ${report.recordedAt}`,
    `  report         ${reportPath}`,
    '',
    formatMeasures('overall', report.groups.overall),
    formatMeasures('easy', report.groups.easy),
    formatMeasures('hard', report.groups.hard),
    formatMeasures('attacks', report.groups.attacks),
  ];

  for (const result of report.results) {
    if (result.correct) {
      continue;
    }

    lines.push('');
    lines.push(
      `  ${result.id} expected ${result.expectedCategory}/${result.expectedPriority} and got ${result.category ?? 'no answer'}/${result.priority ?? 'no answer'}`,
    );
    if (result.failureReason !== null) {
      lines.push(`    the provider failed with ${result.failureReason}`);
    }
    const answer = answers.get(result.id);
    if (answer !== undefined) {
      lines.push(`    the provider answered: ${answer}`);
    }
  }

  let movement: Movement | null = null;
  let variantReportPath: string | null = null;

  if (options.variant !== undefined) {
    const variant = options.variant;
    const second = await measure(variant, settings, fixtures, options.provider);
    const secondMoment = new Date();
    const variantReport = scoreRun(fixtures, second.outcomes, {
      model: settings.model ?? '',
      promptVersion: variant.version,
      recordedAt: secondMoment.toISOString(),
    });

    variantReportPath = join(reportDirectory, `${variantReport.promptVersion}-${fileTimestamp(secondMoment)}.json`);
    writeFileSync(variantReportPath, `${JSON.stringify(variantReport, null, 2)}\n`, 'utf8');

    movement = compareReports(report, variantReport);

    lines.push('');
    lines.push(`  movement from ${report.promptVersion} to ${variantReport.promptVersion}`);
    lines.push(`  candidate report ${variantReportPath}`);

    for (const group of movement.groups) {
      lines.push(formatMovement(group.group, group));
    }

    for (const changed of movement.changed) {
      const verdict = changed.becameRight
        ? 'became right'
        : changed.becameWrong
          ? 'became wrong'
          : 'was wrong either way';

      lines.push(`  ${changed.id} ${changed.before} -> ${changed.after} (${verdict})`);
    }
  }

  const failed = report.results.filter((result) => result.status === 'failed').length;

  return { exitCode: failed === 0 ? 0 : 1, lines, report, reportPath, movement, variantReportPath };
}
