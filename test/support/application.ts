import { Test } from '@nestjs/testing';
import type { INestApplication, Type } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { AppModule } from '../../src/app.module';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort } from '../../src/capabilities/ai-triage/provider/provider-port';
import { DeterministicReportRenderer } from '../../src/capabilities/task-management/reporting/deterministic-report-renderer';
import { REPORT_RENDERER } from '../../src/capabilities/task-management/reporting/report-renderer';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';
import { AI_SETTINGS } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';
import { serveOpenApiDocument } from '../../src/capabilities/service-runtime/openapi/openapi-setup';
import { PROVIDER_DOUBLE } from './provider-testing.module';

export interface ApplicationOverrides {
  readonly provider?: ProviderPort;
  readonly aiSettings?: AiSettings;
  readonly renderer?: ReportRenderer;
  readonly keepTheRealRenderer?: boolean;
}

   
                                              
  
                                                                             
                                                                             
                                                                              
                      
  
                                                                             
                                                                          
                                                                   
  
                                                                             
                                                                          
                                                                             
                                  
   
export async function createApplication(
  imports: Type[] = [],
  overrides: ApplicationOverrides = {},
): Promise<INestApplication> {
  const builder = Test.createTestingModule({ imports: [AppModule, ...imports] });

  builder.overrideProvider(PROVIDER_PORT).useValue(overrides.provider ?? PROVIDER_DOUBLE);

  if (overrides.keepTheRealRenderer !== true) {
    builder.overrideProvider(REPORT_RENDERER).useValue(overrides.renderer ?? new DeterministicReportRenderer());
  }

  if (overrides.aiSettings !== undefined) {
    builder.overrideProvider(AI_SETTINGS).useValue(overrides.aiSettings);
  }

  const testingModule = await builder.compile();
  const app = testingModule.createNestApplication({ bodyParser: false });

  app.setGlobalPrefix(API_PREFIX);

  serveOpenApiDocument(app);

  await app.init();
  app.useLogger(app.get(Logger));

  return app;
}
