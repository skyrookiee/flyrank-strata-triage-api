import type { Server } from 'node:http';
import { createAccount } from './account';
import type { TestAccount } from './account';
import type { DeterministicProviderDouble } from './deterministic-provider-double';

export const JOURNEY_ANSWER = {
  category: 'bug',
  priority: 'high',
  confidence: 0.98,
  reason: 'The cart totals endpoint dereferences a null total.',
  suggestedLabels: ['payments'],
} as const;

export const JOURNEY_TOKENS = { inputTokens: 640, outputTokens: 48 } as const;

export function scriptJourneyAnswer(provider: DeterministicProviderDouble): void {
  provider.scriptResult({
    text: JSON.stringify(JOURNEY_ANSWER),
    usage: { ...JOURNEY_TOKENS },
  });
}

export async function createJourneyAccount(server: Server, name: string): Promise<TestAccount> {
  return createAccount(server, `journey-${name}@example.com`);
}
