import { ProviderFailureError } from '../../src/capabilities/ai-triage/provider/provider-failure.error';
import type {
  ProviderFailure,
  ProviderPort,
  ProviderRequest,
  ProviderResult,
} from '../../src/capabilities/ai-triage/provider/provider-port';

export class UnstubbedProviderError extends Error {
  constructor(model: string) {
    super(`the provider double has no script for model "${model}"`);
    this.name = 'UnstubbedProviderError';
  }
}

type Script =
  | { kind: 'result'; result: ProviderResult; delayMs?: number }
  | { kind: 'failure'; failure: ProviderFailure; delayMs?: number };

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

export class DeterministicProviderDouble implements ProviderPort {
  private readonly scripts: Script[] = [];
  private readonly received: ProviderRequest[] = [];
  private running = 0;
  private peak = 0;

  scriptResult(result: ProviderResult, delayMs?: number): void {
    this.scripts.push({ kind: 'result', result, ...(delayMs === undefined ? {} : { delayMs }) });
  }

  scriptFailure(failure: ProviderFailure): void {
    this.scripts.push({ kind: 'failure', failure });
  }

  scriptInvalidOutput(text: string): void {
    this.scriptResult({ text, usage: {} });
  }

  scriptTimeout(delayMs?: number): void {
    this.scripts.push({
      kind: 'failure',
      failure: { class: 'timeout', retryable: true },
      ...(delayMs === undefined ? {} : { delayMs }),
    });
  }

  scriptThrottle(retryAfterMs = 1000): void {
    this.scripts.push({
      kind: 'failure',
      failure: { class: 'throttled', retryable: true, retryAfterMs },
    });
  }

  scriptUnavailable(): void {
    this.scripts.push({
      kind: 'failure',
      failure: { class: 'unavailable', retryable: true },
    });
  }

  scriptRejectedCredential(): void {
    this.scripts.push({
      kind: 'failure',
      failure: { class: 'credential_rejected', retryable: false },
    });
  }

  reset(): void {
    this.scripts.length = 0;
    this.received.length = 0;
  }

  requests(): readonly ProviderRequest[] {
    return [...this.received];
  }

  maximumConcurrency(): number {
    return this.peak;
  }

  async complete(request: ProviderRequest): Promise<ProviderResult> {
    this.received.push(request);
    this.running += 1;
    this.peak = Math.max(this.peak, this.running);

    try {
      const script = this.scripts.shift();

      if (script === undefined) {
        throw new UnstubbedProviderError(request.model);
      }
      if (script.delayMs !== undefined) {
        await wait(script.delayMs);
      }
      if (script.kind === 'failure') {
        throw new ProviderFailureError(script.failure);
      }

      return script.result;
    } finally {
      this.running -= 1;
    }
  }
}
