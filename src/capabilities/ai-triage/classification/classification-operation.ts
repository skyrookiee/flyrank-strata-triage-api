import { Logger } from '@nestjs/common';
import type { ProviderPort, ProviderResult } from '../provider/provider-port';
import { measuredCall, providerFailureOf, providerRequest, requestCeiling } from '../provider/provider-call';
import type { PromptAsset } from '../prompt/prompt-asset';
import { PromptRenderError, renderPrompt } from '../prompt/prompt-builder';
import { assertWithinInputBudget } from '../../service-runtime/limits/input-budget';
import { TokenTotal } from '../provider/token-total';
import type { Classification, PermittedValues } from '../response/classification-validator';
import { readClassification } from '../response/classification-validator';
import { describeBrokenRules } from '../response/quarantine';
import type { ClassificationMetrics, ClassificationOutcome, FailureClass } from './classification-outcome';
import { renderRepairPrompt } from './repair-prompt';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';
import { AiInvalidInputError } from '../../service-runtime/errors/service-error';

export type Clock = () => number;

const FALLBACK: Classification = {
  category: 'other',
  priority: 'medium',
  confidence: 0,
  reason: 'The AI capability is disabled: no model was asked.',
  suggestedLabels: [],
};

export interface ClassificationRequest {
  readonly title: string;
  readonly description: string;
  readonly permitted: PermittedValues;
}

export class ClassificationOperation {
  private readonly logger = new Logger(ClassificationOperation.name);

  constructor(
    private readonly provider: ProviderPort,
    private readonly asset: PromptAsset,
    private readonly settings: AiSettings,
    private readonly clock: Clock = () => Date.now(),
  ) {}

  async classify(request: ClassificationRequest): Promise<ClassificationOutcome> {
    if (!this.settings.enabled) {
      return this.fallback();
    }

    let rendered;

    try {
      rendered = renderPrompt(this.asset, {
        title: request.title,
        description: request.description,
      });
    } catch (error) {
      if (error instanceof PromptRenderError) {
        throw new AiInvalidInputError();
      }

      throw error;
    }

    assertWithinInputBudget(rendered.systemPrompt, rendered.userPrompt, this.settings.maxInputTokens);

    const startedAt = this.clock();
    const deadline = startedAt + this.settings.totalTimeoutMs;
    const usage = new TokenTotal();
    let requestId: string | undefined;

    const firstCeiling = requestCeiling(this.settings.attemptTimeoutMs, deadline, this.clock());
    if (firstCeiling <= 0) {
      return this.failed('timeout', this.metrics(usage, startedAt, 0, requestId));
    }

    let first: ProviderResult;
    const firstStarted = this.clock();

    try {
      first = await this.ask(rendered.systemPrompt, rendered.userPrompt, firstCeiling);
    } catch (error) {
      const failure = providerFailureOf(error);
      return this.failed(failure.class, this.metrics(usage, startedAt, 0, requestId), failure.retryAfterMs);
    }

    this.logCall('first', first, this.clock() - firstStarted, 0);
    usage.add(first.usage);
    requestId = first.requestId;

    const answer = readClassification(first.text, request.permitted);

    if (answer.ok) {
      return {
        status: 'success',
        result: answer.classification,
        ...this.metrics(usage, startedAt, 0, requestId),
      };
    }

                                                                           
                                                                            
    if ((this.settings.maxCallsPerRequest ?? 2) < 2) {
      return this.failed(
        'invalid_output',
        this.metrics(usage, startedAt, 0, requestId),
        undefined,
        describeBrokenRules(answer.failures),
        first.text,
      );
    }

    const repairCeiling = requestCeiling(this.settings.attemptTimeoutMs, deadline, this.clock());
    if (repairCeiling <= 0) {
      return this.failed('timeout', this.metrics(usage, startedAt, 0, requestId));
    }

    const repairPrompt = renderRepairPrompt(answer.failures, {
      title: request.title,
      description: request.description,
    });

    let repairIssued = false;

    let repair: ProviderResult;
    const repairStarted = this.clock();

    try {
      repairIssued = true;
      repair = await this.ask(rendered.systemPrompt, repairPrompt, repairCeiling);
    } catch (error) {
      const failure = providerFailureOf(error);
      return this.failed(
        failure.class,
        this.metrics(usage, startedAt, repairIssued ? 1 : 0, requestId),
        failure.retryAfterMs,
      );
    }

    this.logCall('repair', repair, this.clock() - repairStarted, 1);
    usage.add(repair.usage);
    requestId = repair.requestId ?? requestId;

    const repaired = readClassification(repair.text, request.permitted);

    if (repaired.ok) {
      return {
        status: 'repaired',
        result: repaired.classification,
        ...this.metrics(usage, startedAt, repairIssued ? 1 : 0, requestId),
      };
    }

    return this.failed(
      'invalid_output',
      this.metrics(usage, startedAt, repairIssued ? 1 : 0, requestId),
      undefined,
      describeBrokenRules(repaired.failures),
      repair.text,
    );
  }

  private fallback(): ClassificationOutcome {
    return {
      status: 'success',
      result: FALLBACK,
      model: '',
      promptVersion: this.asset.version,
      durationMs: 0,
      repairCount: 0,
    };
  }

  private async ask(systemPrompt: string, userPrompt: string, timeoutMs: number): Promise<ProviderResult> {
    return this.provider.complete(
      providerRequest('classification', systemPrompt, userPrompt, this.settings, timeoutMs),
    );
  }

  private logCall(phase: 'first' | 'repair', result: ProviderResult, durationMs: number, repairCount: 0 | 1): void {
    this.logger.debug(
      {
        event: 'ai_call',
        kind: 'classification',
        phase,
        promptVersion: this.asset.version,
        model: this.settings.model ?? '',
        inputTokens: result.usage.inputTokens ?? null,
        outputTokens: result.usage.outputTokens ?? null,
        durationMs,
        repairCount,
        requestId: result.requestId ?? null,
        finishReason: result.finishReason ?? null,
      },
      'the provider answered',
    );
  }

  private failed(
    failureClass: FailureClass,
    metrics: ClassificationMetrics,
    retryAfterMs?: number,
    brokenRules?: readonly string[],
    rawOutput?: string,
  ): ClassificationOutcome {
    return {
      status: 'failed',
      failureClass,
      ...metrics,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      ...(brokenRules === undefined ? {} : { brokenRules }),
      ...(rawOutput === undefined ? {} : { rawOutput }),
    };
  }

  private metrics(
    usage: TokenTotal,
    startedAt: number,
    repairCount: 0 | 1,
    requestId: string | undefined,
  ): ClassificationMetrics {
    return {
      ...measuredCall(this.settings.model ?? '', this.asset.version, usage, this.clock() - startedAt, requestId),
      repairCount,
    };
  }
}
