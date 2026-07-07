import type { ProviderUsage } from './provider-port';

export class TokenTotal {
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
