import { Module } from '@nestjs/common';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { DeterministicProviderDouble } from './deterministic-provider-double';

export const PROVIDER_DOUBLE = new DeterministicProviderDouble();

@Module({
  providers: [
    { provide: DeterministicProviderDouble, useValue: PROVIDER_DOUBLE },
    { provide: PROVIDER_PORT, useExisting: DeterministicProviderDouble },
  ],
  exports: [PROVIDER_PORT, DeterministicProviderDouble],
})
export class ProviderTestingModule {}
