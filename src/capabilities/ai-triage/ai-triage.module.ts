import { Module } from '@nestjs/common';
import { ClassificationOperation } from './classification/classification-operation';
import { BOUNDED_PROVIDER_PORT, BoundedProvider } from './limits/bounded-provider';
import { CapabilitySwitch } from './limits/capability-switch';
import { ConcurrencyCeiling } from './limits/concurrency-ceiling';
import { RateLimiter } from './limits/rate-limiter';
import { ProviderAdapter } from './provider/provider-adapter';
import { PROVIDER_PORT } from './provider/provider-port';
import type { ProviderPort } from './provider/provider-port';
import { PROMPT_ASSET, loadPromptAsset } from './prompt/prompt-asset';
import type { PromptAsset } from './prompt/prompt-asset';
import { ConfigurationModule } from '../service-runtime/configuration/configuration.module';
import { AI_SETTINGS } from '../service-runtime/configuration/ai-settings';
import type { AiSettings } from '../service-runtime/configuration/ai-settings';

   
                                  
  
                                                                         
                                                                              
                                                                          
                                     
  
                                                                              
                                                                            
                                                                         
                                                                         
         
  
                                                                              
                                                                            
  
                                                                            
                                                                            
                                                                      
   
@Module({
  imports: [ConfigurationModule],
  providers: [
    {
      provide: PROVIDER_PORT,
      useFactory: (settings: AiSettings) => new ProviderAdapter(settings),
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
    {
      provide: PROMPT_ASSET,
      useFactory: () => loadPromptAsset(),
    },
    {
      provide: ClassificationOperation,
      useFactory: (provider: ProviderPort, asset: PromptAsset, settings: AiSettings) =>
        new ClassificationOperation(provider, asset, settings),
      inject: [BOUNDED_PROVIDER_PORT, PROMPT_ASSET, AI_SETTINGS],
    },
  ],
  exports: [PROVIDER_PORT, BOUNDED_PROVIDER_PORT, PROMPT_ASSET, ClassificationOperation, CapabilitySwitch, RateLimiter],
})
export class AiTriageModule {}
