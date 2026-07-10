import type { ProviderPort, ProviderRequest, ProviderResult } from './provider-port';

const CLASSIFICATION = {
  category: 'other',
  priority: 'medium',
  confidence: 0.2,
  reason: 'No model was asked: the local provider answers every task the same way.',
  suggestedLabels: [],
};

const DECISION = 'NO';

export class StubProvider implements ProviderPort {
  complete(request: ProviderRequest): Promise<ProviderResult> {
    const text = request.kind === 'decision' ? DECISION : JSON.stringify(CLASSIFICATION);

    return Promise.resolve({
      text,
      finishReason: 'stop',
      usage: {},
    });
  }
}
