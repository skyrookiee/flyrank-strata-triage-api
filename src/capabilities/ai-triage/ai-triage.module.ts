import { Module } from '@nestjs/common';
import { CqrsModule } from '@nestjs/cqrs';
import { AttemptModule } from './attempts/attempt.module';
import { ClassificationOperation } from './classification/classification-operation';
import { DecisionOperation } from './decision/decision-operation';
import { DecisionStore } from './decision/decision-store';
import { BOUNDED_PROVIDER_PORT, BoundedProvider } from './limits/bounded-provider';
import { CapabilitySwitch } from './limits/capability-switch';
import { ConcurrencyCeiling } from './limits/concurrency-ceiling';
import { RateLimiter } from './limits/rate-limiter';
import { ProviderAdapter } from './provider/provider-adapter';
import { QuarantineWriter } from './quarantine/quarantine-writer';
import { PROVIDER_PORT } from './provider/provider-port';
import type { ProviderPort } from './provider/provider-port';
import { StubProvider } from './provider/stub-provider';
import { PROMPT_ASSET, loadPromptAsset } from './prompt/prompt-asset';
import type { PromptAsset } from './prompt/prompt-asset';
import { DECISION_PROMPT_ASSET, loadDecisionPromptAsset } from './prompt/prompt-asset';
import { UsageController } from './usage/usage.controller';
import { UsageHandler } from './usage/usage.handler';
import { UsageStore } from './usage/usage-store';
import { ConfigurationModule } from '../service-runtime/configuration/configuration.module';
import { ServiceRuntimeModule } from '../service-runtime/service-runtime.module';
import { ConnectionModule } from '../service-runtime/connection/connection.module';
import { AI_SETTINGS } from '../service-runtime/configuration/ai-settings';
import type { AiSettings } from '../service-runtime/configuration/ai-settings';

   
                                  
  
                                                                         
                                                                             
                                                                          
                                                                                
                                                                              
                                             
  
                                                                              
                                                                            
                                                                         
                                                                         
         
  
                                                                              
                                                                            
  
                                                                            
                                                                            
                                                                      
   
@Module({
  imports: [ConfigurationModule, ServiceRuntimeModule, ConnectionModule, CqrsModule, AttemptModule],
  controllers: [UsageController],
  providers: [
    {
      provide: PROVIDER_PORT,
      useFactory: (settings: AiSettings) =>
        settings.mode === 'stub' ? new StubProvider() : new ProviderAdapter(settings),
      inject: [AI_SETTINGS],
    },
    {
      provide: BOUNDED_PROVIDER_PORT,
      useFactory: (port: ProviderPort, settings: AiSettings) =>
        new BoundedProvider(port, new ConcurrencyCeiling(settings.maxConcurrency)),
      inject: [PROVIDER_PORT, AI_SETTINGS],
    },
    {
      provide: RateLimiter,
      useFactory: (settings: AiSettings) => new RateLimiter(settings.rateLimitPerMinute),
      inject: [AI_SETTINGS],
    },
    CapabilitySwitch,
    QuarantineWriter,
    DecisionStore,
    UsageHandler,
    UsageStore,
    {
      provide: PROMPT_ASSET,
      useFactory: () => loadPromptAsset(),
    },
    {
      provide: DECISION_PROMPT_ASSET,
      useFactory: () => loadDecisionPromptAsset(),
    },
    {
      provide: ClassificationOperation,
      useFactory: (provider: ProviderPort, asset: PromptAsset, settings: AiSettings) =>
        new ClassificationOperation(provider, asset, settings),
      inject: [BOUNDED_PROVIDER_PORT, PROMPT_ASSET, AI_SETTINGS],
    },
    {
      provide: DecisionOperation,
      useFactory: (provider: ProviderPort, asset: PromptAsset, settings: AiSettings) =>
        new DecisionOperation(provider, asset, settings),
      inject: [BOUNDED_PROVIDER_PORT, DECISION_PROMPT_ASSET, AI_SETTINGS],
    },
  ],
  exports: [
    PROVIDER_PORT,
    BOUNDED_PROVIDER_PORT,
    PROMPT_ASSET,
    DECISION_PROMPT_ASSET,
    ClassificationOperation,
    DecisionOperation,
    CapabilitySwitch,
    QuarantineWriter,
    DecisionStore,
    RateLimiter,
  ],
})
export class AiTriageModule {}
