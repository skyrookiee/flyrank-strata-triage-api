import { CommandBus, QueryBus } from '@nestjs/cqrs';
import { createApplication } from '../support/application';
import { GenerateReportCommand } from '../../src/capabilities/task-management/commands/generate-report.command';
import { ReadReportExportQuery } from '../../src/capabilities/task-management/queries/read-report-export.query';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { MetricsService } from '../../src/capabilities/service-runtime/metrics/metrics.service';

describe('the table of values of a report', () => {
  it('holds the attempts of the period of the report', async () => {
    const application = await createApplication();
    const commands = application.get(CommandBus);
    const queries = application.get(QueryBus);

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-export@example.com', 'a-long-enough-password'),
    );
    const made = await commands.execute(
      new GenerateReportCommand(registered.id, true, 'usage', { from: null, to: null, days: 30 }),
    );

    const exported = await queries.execute(new ReadReportExportQuery(registered.id, made.report.id));

    expect(exported.csv.split('\n')[0]).toBe('ref,when,status,category,model,tokens_in,tokens_out,duration_ms');
    expect(exported.name).toBe(`strata-usage-${made.report.day}-${made.report.id.slice(0, 6)}.csv`);

    await application.close();
  });

  it('finds no report of another account to export', async () => {
    const application = await createApplication();
    const commands = application.get(CommandBus);
    const queries = application.get(QueryBus);

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-export-owner@example.com', 'a-long-enough-password'),
    );
    const other = await commands.execute(
      new RegisterAccountCommand('integration-export-stranger@example.com', 'a-long-enough-password'),
    );
    const made = await commands.execute(
      new GenerateReportCommand(registered.id, true, 'usage', { from: null, to: null, days: 30 }),
    );

    await expect(queries.execute(new ReadReportExportQuery(other.id, made.report.id))).rejects.toThrow(
      'Report not found',
    );

    await application.close();
  });
});

describe('the measurements of the service', () => {
  it('count the reports the service drew', async () => {
    const application = await createApplication();
    const commands = application.get(CommandBus);
    const metrics = application.get(MetricsService);

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-metrics@example.com', 'a-long-enough-password'),
    );

    await commands.execute(new GenerateReportCommand(registered.id, true, 'usage', { from: null, to: null, days: 30 }));

    expect(metrics.render()).toContain('strata_reports_drawn_total{kind="usage"} 1');

    await application.close();
  });
});
