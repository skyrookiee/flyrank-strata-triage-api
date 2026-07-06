import type { ProviderPort, ProviderRequest, ProviderResult } from '../provider/provider-port';
import type { ConcurrencyCeiling } from './concurrency-ceiling';

export const BOUNDED_PROVIDER_PORT = Symbol('BOUNDED_PROVIDER_PORT');

export class BoundedProvider implements ProviderPort {
  constructor(
    private readonly provider: ProviderPort,
    private readonly ceiling: ConcurrencyCeiling,
  ) {}

  complete(request: ProviderRequest): Promise<ProviderResult> {
    return this.ceiling.run(() => this.provider.complete(request));
  }
}
