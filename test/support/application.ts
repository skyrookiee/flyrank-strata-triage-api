import { Test } from '@nestjs/testing';
import type { INestApplication, Type } from '@nestjs/common';
import { Logger } from 'nestjs-pino';
import { AppModule } from '../../src/app.module';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import type { ProviderPort } from '../../src/capabilities/ai-triage/provider/provider-port';
import { DeterministicReportRenderer } from './deterministic-report-renderer';
import { REPORT_RENDERER } from '../../src/capabilities/task-management/reporting/report-renderer';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';
import { AI_SETTINGS } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import type { AiSettings } from '../../src/capabilities/service-runtime/configuration/ai-settings';
import { API_PREFIX } from '../../src/capabilities/service-runtime/service-identity';
import { serveOpenApiDocument } from '../../src/capabilities/service-runtime/openapi/openapi-setup';
import { installFlowPage } from '../../src/capabilities/service-runtime/flow/static-flow';
import { CONFIGURATION } from '../../src/capabilities/service-runtime/configuration/configuration.module';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { MAIL_TRANSPORT } from '../../src/capabilities/task-management/reporting/mail.service';
import type { MailTransport } from '../../src/capabilities/task-management/reporting/mail.service';
import { PROVIDER_DOUBLE } from './provider-testing.module';

export interface ApplicationOverrides {
  readonly provider?: ProviderPort;
  readonly aiSettings?: AiSettings;
  readonly renderer?: ReportRenderer;
  readonly keepTheRealRenderer?: boolean;
                                                                                
  readonly mailTransport?: MailTransport;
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

  if (overrides.mailTransport !== undefined) {
    builder.overrideProvider(MAIL_TRANSPORT).useValue(overrides.mailTransport);

    const configuration = loadConfiguration();

    builder.overrideProvider(CONFIGURATION).useValue({
      ...configuration,
      mail: { ...configuration.mail, enabled: true },
    });
  }

  if (overrides.aiSettings !== undefined) {
    builder.overrideProvider(AI_SETTINGS).useValue(overrides.aiSettings);
  }

  const testingModule = await builder.compile();
  const app = testingModule.createNestApplication({ bodyParser: false });

  app.setGlobalPrefix(API_PREFIX);

  serveOpenApiDocument(app);
  installFlowPage(app);

  await app.init();
  app.useLogger(app.get(Logger));

  return app;
}
