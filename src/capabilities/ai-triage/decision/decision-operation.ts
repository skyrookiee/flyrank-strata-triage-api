import { Logger } from '@nestjs/common';
import type { ProviderPort, ProviderResult } from '../provider/provider-port';
import { measuredCall, providerFailureOf, providerRequest, requestCeiling } from '../provider/provider-call';
import { TokenTotal } from '../provider/token-total';
import type { PromptAsset } from '../prompt/prompt-asset';
import { PromptRenderError, renderAsset } from '../prompt/prompt-builder';
import { DESCRIPTION_PLACEHOLDER, QUESTION_PLACEHOLDER, TITLE_PLACEHOLDER } from '../prompt/placeholders';
import { assertWithinInputBudget } from '../../service-runtime/limits/input-budget';
import type { FailureClass } from '../classification/classification-outcome';
import { readDecision } from './decision-validator';
import type { DecisionMetrics, DecisionOutcome } from './decision-outcome';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';
import { AiDisabledError, AiInvalidInputError } from '../../service-runtime/errors/service-error';

export type Clock = () => number;

export interface DecisionRequest {
  readonly question: string;
  readonly title: string;
  readonly description: string;
}

export class DecisionOperation {
  private readonly logger = new Logger(DecisionOperation.name);

  constructor(
    private readonly provider: ProviderPort,
    private readonly asset: PromptAsset,
    private readonly settings: AiSettings,
    private readonly clock: Clock = () => Date.now(),
  ) {}

  async decide(request: DecisionRequest): Promise<DecisionOutcome> {
    if (!this.settings.enabled) {
      throw new AiDisabledError();
    }

    let rendered;

    try {
      rendered = renderAsset(this.asset, {
        [QUESTION_PLACEHOLDER]: request.question,
        [TITLE_PLACEHOLDER]: request.title,
        [DESCRIPTION_PLACEHOLDER]: request.description,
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

    const ceiling = requestCeiling(this.settings.attemptTimeoutMs, deadline, this.clock());
    if (ceiling <= 0) {
      return this.failed('timeout', this.metrics(usage, startedAt, undefined));
    }

    let result: ProviderResult;
    const started = this.clock();

    try {
      result = await this.provider.complete(
        providerRequest('decision', rendered.systemPrompt, rendered.userPrompt, this.settings, ceiling),
      );
    } catch (error) {
      const failure = providerFailureOf(error);

      return this.failed(failure.class, this.metrics(usage, startedAt, undefined), failure.retryAfterMs);
    }

    this.logger.debug(
      {
        event: 'ai_call',
        kind: 'decision',
        phase: 'first',
        promptVersion: this.asset.version,
        model: this.settings.model ?? '',
        inputTokens: result.usage.inputTokens ?? null,
        outputTokens: result.usage.outputTokens ?? null,
        durationMs: this.clock() - started,
        repairCount: 0,
        requestId: result.requestId ?? null,
        finishReason: result.finishReason ?? null,
      },
      'the provider answered',
    );

    usage.add(result.usage);

    const answer = readDecision(result.text);
    if (!answer.ok) {
      return this.failed('invalid_output', this.metrics(usage, startedAt, result.requestId), undefined, result.text);
    }

    return {
      status: 'success',
      decision: answer.decision,
      ...this.metrics(usage, startedAt, result.requestId),
    };
  }

  private failed(
    failureClass: FailureClass,
    metrics: DecisionMetrics,
    retryAfterMs?: number,
    rawOutput?: string,
  ): DecisionOutcome {
    return {
      status: 'failed',
      failureClass,
      ...metrics,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      ...(rawOutput === undefined ? {} : { rawOutput }),
    };
  }

  private metrics(usage: TokenTotal, startedAt: number, requestId: string | undefined): DecisionMetrics {
    return measuredCall(this.settings.model ?? '', this.asset.version, usage, this.clock() - startedAt, requestId);
  }
}
