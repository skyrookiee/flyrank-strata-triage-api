import { Module } from '@nestjs/common';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { DeterministicProviderDouble } from './deterministic-provider-double';

@Module({
  providers: [DeterministicProviderDouble, { provide: PROVIDER_PORT, useExisting: DeterministicProviderDouble }],
  exports: [PROVIDER_PORT, DeterministicProviderDouble],
})
export class ProviderTestingModule {}
