import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ClassificationOperation } from '../../src/capabilities/ai-triage/classification/classification-operation';
import { DecisionOperation } from '../../src/capabilities/ai-triage/decision/decision-operation';
import type { PromptAsset } from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import type { ProviderRequest } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';
import { DeterministicProviderDouble } from '../support/deterministic-provider-double';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const triageRoot = join(workspaceRoot, 'src', 'capabilities', 'ai-triage');

const SETTINGS: AiSettings = {
  enabled: true,
  mode: 'stub',
  baseUrl: undefined,
  apiKey: undefined,
  model: 'a-model',
  reasoningEffort: 'low',
  attemptTimeoutMs: 4000,
  totalTimeoutMs: 10000,
  maxOutputTokens: 500,
  maxInputTokens: 8000,
  maxRetries: 0,
  maxConcurrency: 2,
  rateLimitPerMinute: 60,
};

const CLOCK = (): number => 1000;

const CLASSIFICATION_ASSET: PromptAsset = {
  version: 'an-asset',
  systemPrompt: 'Classify the task.',
  userPromptTemplate: '# Input\n{{title}}\n{{description}}\n',
  location: 'an-asset.txt',
};

const DECISION_ASSET: PromptAsset = {
  version: 'an-asset',
  systemPrompt: 'Decide the branch.',
  userPromptTemplate: '# Input\n{{question}}\n{{title}}\n{{description}}\n',
  location: 'an-asset.txt',
};

const VALID_CLASSIFICATION = JSON.stringify({
  category: 'bug',
  priority: 'high',
  confidence: 0.97,
  reason: 'The work is a defect.',
  suggestedLabels: [],
});

const THE_CEILING = {
  name: 'the ceiling of one request',
  marker: /Math\.min\((?:(?:this\.)?settings\.)?attemptTimeoutMs, deadline -/,
};

const THE_RULES = [
  { name: 'the request the provider is given', marker: /reasoningEffort: [\w.]*settings\.reasoningEffort/ },
  {
    name: 'the class a provider failure ends the work with',
    marker: /return error\.failure;[\s\S]{0,300}?throw error;/,
  },
  THE_CEILING,
  { name: 'what one provider call measured', marker: /readonly inputTokens\?: number;/ },
];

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

function requestAt(double: DeterministicProviderDouble, index: number): ProviderRequest {
  const request = double.requests()[index];

  if (request === undefined) {
    throw new Error(`the provider was asked ${index} times and not once more`);
  }

  return request;
}

describe('the provider call is one thing', () => {
  it('finds the file that writes a rule and the files that ask it', () => {
    const writes = 'const ceiling = Math.min(settings.attemptTimeoutMs, deadline - now);\n';
    const asks = 'const ceiling = requestCeiling(settings.attemptTimeoutMs, deadline, now);\n';

    expect(THE_CEILING.marker.test(writes)).toBe(true);
    expect(THE_CEILING.marker.test(asks)).toBe(false);
  });

  it('writes each rule of a provider call once, in one place', () => {
    const files = capabilityFiles(triageRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const spread: string[] = [];

    for (const rule of THE_RULES) {
      const where = files.filter((file) => rule.marker.test(sources.get(file) ?? ''));

      if (where.length !== 1) {
        spread.push(`${rule.name}: ${where.map((file) => relative(workspaceRoot, file)).join(', ')}`);
      }
    }

    expect(spread).toEqual([]);
  });

  it('asks the provider the same way and records the same measurements', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptResult({
      text: VALID_CLASSIFICATION,
      requestId: 'a-request',
      usage: { inputTokens: 120, outputTokens: 40 },
    });
    double.scriptResult({
      text: 'yes',
      requestId: 'a-request',
      usage: { inputTokens: 120, outputTokens: 40 },
    });

    const classification = new ClassificationOperation(double, CLASSIFICATION_ASSET, SETTINGS, CLOCK);
    const decision = new DecisionOperation(double, DECISION_ASSET, SETTINGS, CLOCK);

    const classified = await classification.classify({
      title: 'A task',
      description: 'A body',
      permitted: { categories: TASK_CATEGORIES, priorities: TASK_PRIORITIES },
    });
    const decided = await decision.decide({
      question: 'Is it worth it?',
      title: 'A task',
      description: 'A body',
    });

    const classificationRequest = requestAt(double, 0);
    const decisionRequest = requestAt(double, 1);

    expect(Object.keys(classificationRequest).sort()).toEqual(Object.keys(decisionRequest).sort());
    expect(classificationRequest.kind).toBe('classification');
    expect(decisionRequest.kind).toBe('decision');
    expect(classificationRequest.model).toBe('a-model');
    expect(classificationRequest.reasoningEffort).toBe('low');
    expect(classificationRequest.maxOutputTokens).toBe(500);
    expect(classificationRequest.timeoutMs).toBe(4000);
    expect(classificationRequest.model).toBe(decisionRequest.model);
    expect(classificationRequest.reasoningEffort).toBe(decisionRequest.reasoningEffort);
    expect(classificationRequest.maxOutputTokens).toBe(decisionRequest.maxOutputTokens);
    expect(classificationRequest.timeoutMs).toBe(decisionRequest.timeoutMs);

    expect(classified.model).toBe('a-model');
    expect(classified.promptVersion).toBe('an-asset');
    expect(classified.inputTokens).toBe(120);
    expect(classified.outputTokens).toBe(40);
    expect(classified.durationMs).toBe(0);
    expect(classified.providerRequestId).toBe('a-request');
    expect(classified.model).toBe(decided.model);
    expect(classified.promptVersion).toBe(decided.promptVersion);
    expect(classified.inputTokens).toBe(decided.inputTokens);
    expect(classified.outputTokens).toBe(decided.outputTokens);
    expect(classified.durationMs).toBe(decided.durationMs);
    expect(classified.providerRequestId).toBe(decided.providerRequestId);
  });

  it('ends a provider failure with the class the provider named', async () => {
    const double = new DeterministicProviderDouble();
    double.scriptUnavailable();

    const decision = new DecisionOperation(double, DECISION_ASSET, SETTINGS, CLOCK);

    const decided = await decision.decide({
      question: 'Is it worth it?',
      title: 'A task',
      description: 'A body',
    });

    expect(decided.status).toBe('failed');
    expect(decided.status === 'failed' && decided.failureClass).toBe('unavailable');
  });
});
