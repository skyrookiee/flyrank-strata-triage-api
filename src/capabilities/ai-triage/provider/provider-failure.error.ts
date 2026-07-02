import type { ProviderFailure } from './provider-port';

export class ProviderFailureError extends Error {
  constructor(public readonly failure: ProviderFailure) {
    super(failure.class);
    this.name = 'ProviderFailureError';
  }
}
