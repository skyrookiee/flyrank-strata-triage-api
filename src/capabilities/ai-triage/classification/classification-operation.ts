import { ProviderFailureError } from '../provider/provider-failure.error';
import type {
  ProviderFailure,
  ProviderPort,
  ProviderRequest,
  ProviderResult,
  ProviderUsage,
} from '../provider/provider-port';
import type { PromptAsset } from '../prompt/prompt-asset';
import { renderPrompt } from '../prompt/prompt-builder';
import type { PermittedValues } from '../response/classification-validator';
import { readClassification } from '../response/classification-validator';
import type { ClassificationMetrics, ClassificationOutcome, FailureClass } from './classification-outcome';
import { renderRepairPrompt } from './repair-prompt';
import type { ServiceConfiguration } from '../../service-runtime/configuration/configuration';
import { AiDisabledError } from '../../service-runtime/errors/service-error';

export type Clock = () => number;

export interface ClassificationRequest {
  readonly title: string;
  readonly description: string;
  readonly permitted: PermittedValues;
}

class TokenTotal {
  private input: number | undefined;
  private output: number | undefined;

  add(usage: ProviderUsage): void {
    if (usage.inputTokens !== undefined) {
      this.input = (this.input ?? 0) + usage.inputTokens;
    }
    if (usage.outputTokens !== undefined) {
      this.output = (this.output ?? 0) + usage.outputTokens;
    }
  }

  get inputTokens(): number | undefined {
    return this.input;
  }

  get outputTokens(): number | undefined {
    return this.output;
  }
}

export class ClassificationOperation {
  constructor(
    private readonly provider: ProviderPort,
    private readonly asset: PromptAsset,
    private readonly configuration: ServiceConfiguration,
    private readonly clock: Clock = () => Date.now(),
  ) {}

  async classify(request: ClassificationRequest): Promise<ClassificationOutcome> {
    if (!this.configuration.aiCapability.enabled) {
      throw new AiDisabledError();
    }

    const rendered = renderPrompt(this.asset, {
      title: request.title,
      description: request.description,
    });

    const startedAt = this.clock();
    const deadline = startedAt + this.configuration.aiCapability.totalTimeoutMs;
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

    return this.failed('invalid_output', this.metrics(usage, startedAt, repairIssued ? 1 : 0, requestId));
  }

  private ceiling(deadline: number): number {
    return Math.min(this.configuration.aiCapability.attemptTimeoutMs, deadline - this.clock());
  }

     
                            
    
                                                                       
                                                                      
                                                          
    
                                                                         
                                                                              
                                                                          
               
     
  private async ask(systemPrompt: string, userPrompt: string, timeoutMs: number): Promise<ProviderResult> {
    return this.provider.complete(this.request(systemPrompt, userPrompt, timeoutMs));
  }

  private request(systemPrompt: string, userPrompt: string, timeoutMs: number): ProviderRequest {
    const provider = this.configuration.aiProvider;

    return {
      systemPrompt,
      userPrompt,
      model: provider.model ?? '',
      reasoningEffort: provider.reasoningEffort ?? '',
      maxOutputTokens: this.configuration.aiCapability.maxOutputTokens,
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
  ): ClassificationOutcome {
    return {
      status: 'failed',
      failureClass,
      ...metrics,
      ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
    };
  }

  private metrics(
    usage: TokenTotal,
    startedAt: number,
    repairCount: 0 | 1,
    requestId: string | undefined,
  ): ClassificationMetrics {
    return {
      model: this.configuration.aiProvider.model ?? '',
      promptVersion: this.asset.version,
      ...(usage.inputTokens === undefined ? {} : { inputTokens: usage.inputTokens }),
      ...(usage.outputTokens === undefined ? {} : { outputTokens: usage.outputTokens }),
      durationMs: this.clock() - startedAt,
      repairCount,
      ...(requestId === undefined ? {} : { providerRequestId: requestId }),
    };
  }
}
