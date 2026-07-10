import { ProviderFailureError } from '../provider/provider-failure.error';
import type { ProviderFailure, ProviderPort, ProviderRequest, ProviderResult } from '../provider/provider-port';
import type { PromptAsset } from '../prompt/prompt-asset';
import { renderPrompt } from '../prompt/prompt-builder';
import { assertWithinInputBudget } from '../../service-runtime/limits/input-budget';
import { TokenTotal } from '../provider/token-total';
import type { Classification, PermittedValues } from '../response/classification-validator';
import { readClassification } from '../response/classification-validator';
import { describeBrokenRules } from '../response/quarantine';
import type { ClassificationMetrics, ClassificationOutcome, FailureClass } from './classification-outcome';
import { renderRepairPrompt } from './repair-prompt';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';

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

    const rendered = renderPrompt(this.asset, {
      title: request.title,
      description: request.description,
    });

    assertWithinInputBudget(rendered.systemPrompt, rendered.userPrompt, this.settings.maxInputTokens);

    const startedAt = this.clock();
    const deadline = startedAt + this.settings.totalTimeoutMs;
    const usage = new TokenTotal();
    let requestId: string | undefined;

    const firstCeiling = this.ceiling(deadline);
    if (firstCeiling <= 0) {
      return this.failed('timeout', this.metrics(usage, startedAt, 0, requestId));
    }

    let first: ProviderResult;
    try {
      first = await this.ask(rendered.systemPrompt, rendered.userPrompt, firstCeiling);
    } catch (error) {
      const failure = this.providerFailureOf(error);
      return this.failed(failure.class, this.metrics(usage, startedAt, 0, requestId), failure.retryAfterMs);
    }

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

    const repairCeiling = this.ceiling(deadline);
    if (repairCeiling <= 0) {
      return this.failed('timeout', this.metrics(usage, startedAt, 0, requestId));
    }

    const repairPrompt = renderRepairPrompt(answer.failures, {
      title: request.title,
      description: request.description,
    });

    let repairIssued = false;

    let repair: ProviderResult;
    try {
      repairIssued = true;
      repair = await this.ask(rendered.systemPrompt, repairPrompt, repairCeiling);
    } catch (error) {
      const failure = this.providerFailureOf(error);
      return this.failed(
        failure.class,
        this.metrics(usage, startedAt, repairIssued ? 1 : 0, requestId),
        failure.retryAfterMs,
      );
    }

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

  private ceiling(deadline: number): number {
    return Math.min(this.settings.attemptTimeoutMs, deadline - this.clock());
  }

     
                            
    
                                                                       
                                                                      
                                                          
    
                                                                         
                                                                              
                                                                          
               
     
  private async ask(systemPrompt: string, userPrompt: string, timeoutMs: number): Promise<ProviderResult> {
    return this.provider.complete(this.request(systemPrompt, userPrompt, timeoutMs));
  }

  private request(systemPrompt: string, userPrompt: string, timeoutMs: number): ProviderRequest {
    return {
      kind: 'classification',
      systemPrompt,
      userPrompt,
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

  private failed(
    failureClass: FailureClass,
    metrics: ClassificationMetrics,
    retryAfterMs?: number,
    brokenRules?: readonly string[],
  ): ClassificationOutcome {
    return {
      status: 'failed',
      failureClass,
      ...metrics,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      ...(brokenRules === undefined ? {} : { brokenRules }),
    };
  }

  private metrics(
    usage: TokenTotal,
    startedAt: number,
    repairCount: 0 | 1,
    requestId: string | undefined,
  ): ClassificationMetrics {
    return {
      model: this.settings.model ?? '',
      promptVersion: this.asset.version,
      ...(usage.inputTokens === undefined ? {} : { inputTokens: usage.inputTokens }),
      ...(usage.outputTokens === undefined ? {} : { outputTokens: usage.outputTokens }),
      durationMs: this.clock() - startedAt,
      repairCount,
      ...(requestId === undefined ? {} : { providerRequestId: requestId }),
    };
  }
}
