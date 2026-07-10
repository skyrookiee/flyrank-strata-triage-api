import { ProviderFailureError } from '../provider/provider-failure.error';
import type { ProviderFailure, ProviderPort, ProviderRequest, ProviderResult } from '../provider/provider-port';
import { TokenTotal } from '../provider/token-total';
import type { PromptAsset } from '../prompt/prompt-asset';
import { renderAsset } from '../prompt/prompt-builder';
import { assertWithinInputBudget } from '../../service-runtime/limits/input-budget';
import type { FailureClass } from '../classification/classification-outcome';
import { readDecision } from './decision-validator';
import type { DecisionMetrics, DecisionOutcome } from './decision-outcome';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';
import { AiDisabledError } from '../../service-runtime/errors/service-error';

export type Clock = () => number;

export interface DecisionRequest {
  readonly question: string;
  readonly title: string;
  readonly description: string;
}

const QUESTION_PLACEHOLDER = '{{question}}';
const TITLE_PLACEHOLDER = '{{title}}';
const DESCRIPTION_PLACEHOLDER = '{{description}}';

export class DecisionOperation {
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

    const rendered = renderAsset(this.asset, {
      [QUESTION_PLACEHOLDER]: request.question,
      [TITLE_PLACEHOLDER]: request.title,
      [DESCRIPTION_PLACEHOLDER]: request.description,
    });

    assertWithinInputBudget(rendered.systemPrompt, rendered.userPrompt, this.settings.maxInputTokens);

    const startedAt = this.clock();
    const deadline = startedAt + this.settings.totalTimeoutMs;
    const usage = new TokenTotal();

    const ceiling = Math.min(this.settings.attemptTimeoutMs, deadline - this.clock());
    if (ceiling <= 0) {
      return this.failed('timeout', this.metrics(usage, startedAt, undefined));
    }

    let result: ProviderResult;
    try {
      result = await this.provider.complete(this.request(rendered, ceiling));
    } catch (error) {
      const failure = this.providerFailureOf(error);

      return this.failed(failure.class, this.metrics(usage, startedAt, undefined), failure.retryAfterMs);
    }

    usage.add(result.usage);

    const answer = readDecision(result.text);
    if (!answer.ok) {
      return this.failed('invalid_output', this.metrics(usage, startedAt, result.requestId));
    }

    return {
      status: 'success',
      decision: answer.decision,
      ...this.metrics(usage, startedAt, result.requestId),
    };
  }

  private request(rendered: { systemPrompt: string; userPrompt: string }, timeoutMs: number): ProviderRequest {
    return {
      kind: 'decision',
      systemPrompt: rendered.systemPrompt,
      userPrompt: rendered.userPrompt,
      model: this.settings.model ?? '',
      reasoningEffort: this.settings.reasoningEffort ?? '',
      maxOutputTokens: this.settings.maxOutputTokens,
      timeoutMs,
    };
  }

  private providerFailureOf(error: unknown): ProviderFailure {
    if (error instanceof ProviderFailureError) {
      return error.failure;
    }

    throw error;
  }

  private failed(failureClass: FailureClass, metrics: DecisionMetrics, retryAfterMs?: number): DecisionOutcome {
    return {
      status: 'failed',
      failureClass,
      ...metrics,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    };
  }

  private metrics(usage: TokenTotal, startedAt: number, requestId: string | undefined): DecisionMetrics {
    return {
      model: this.settings.model ?? '',
      promptVersion: this.asset.version,
      ...(usage.inputTokens === undefined ? {} : { inputTokens: usage.inputTokens }),
      ...(usage.outputTokens === undefined ? {} : { outputTokens: usage.outputTokens }),
      durationMs: this.clock() - startedAt,
      ...(requestId === undefined ? {} : { providerRequestId: requestId }),
    };
  }
}
