import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { PROVIDER_PORT } from '../../src/capabilities/ai-triage/provider/provider-port';
import { PdfKitReportRenderer } from '../../src/capabilities/task-management/reporting/pdfkit-report-renderer';
import { REPORT_RENDERER } from '../../src/capabilities/task-management/reporting/report-renderer';
import type { ReportRenderer } from '../../src/capabilities/task-management/reporting/report-renderer';
import { PROVIDER_DOUBLE } from '../support/provider-testing.module';

describe('the report renderer the service runs with', () => {
  it('is the real writer and not the one the suites use', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PROVIDER_PORT)
      .useValue(PROVIDER_DOUBLE)
      .compile();

    const renderer = module.get<ReportRenderer>(REPORT_RENDERER);

    expect(renderer).toBeInstanceOf(PdfKitReportRenderer);

    await module.close();
  });
});
