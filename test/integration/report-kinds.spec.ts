import { CommandBus } from '@nestjs/cqrs';
import { createApplication } from '../support/application';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { GenerateReportCommand } from '../../src/capabilities/task-management/commands/generate-report.command';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import { ReportFileStore } from '../../src/capabilities/task-management/reporting/report-file-store';
import { loadConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';
import { readPdfPages } from '../support/pdf-document';

describe('the reports of the kinds the service makes', () => {
  let application: Awaited<ReturnType<typeof createApplication>>;
  let commands: CommandBus;
  let files: ReportFileStore;
  let owner: string;

  beforeAll(async () => {
    application = await createApplication();
    commands = application.get(CommandBus);
    files = new ReportFileStore(loadConfiguration());

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-kinds@example.com', 'a-long-enough-password'),
    );
    owner = registered.id;
  });

  afterAll(async () => {
    await application.close();
  });

  async function aReportOf(kind: 'usage' | 'operations' | 'combined'): Promise<string> {
    const result = await commands.execute(
      new GenerateReportCommand(owner, true, kind, { from: null, to: null, days: 30 }),
    );

    const bytes = await files.read(result.report.id);

    return readPdfPages(bytes).join('\n');
  }

  it('makes a report of the work of the model', async () => {
    const text = await aReportOf('usage');

    expect(text).toContain('Strata activity report');
    expect(text).toContain('Activity per day');
    expect(text).not.toContain('Workflow runs');
  });

  it('makes a report of the work of the account', async () => {
    const text = await aReportOf('operations');

    expect(text).toContain('Strata operations report');
    expect(text).toContain('Tasks');
    expect(text).toContain('Workflow runs');
    expect(text).not.toContain('Activity per day');
  });

  it('makes a report of both', async () => {
    const text = await aReportOf('combined');

    expect(text).toContain('Strata activity and operations report');
    expect(text).toContain('Activity per day');
    expect(text).toContain('Workflow runs');
  });

  it('makes a report of the days the caller names', async () => {
    const result = await commands.execute(
      new GenerateReportCommand(owner, true, 'usage', { from: null, to: null, days: 7 }),
    );

    const days = (result.report.periodTo.getTime() - result.report.periodFrom.getTime()) / (24 * 60 * 60 * 1000);

    expect(days).toBe(7);
  });

  it('makes a report of the period the caller names', async () => {
    const result = await commands.execute(
      new GenerateReportCommand(owner, true, 'usage', {
        from: new Date('2026-10-01T00:00:00.000Z'),
        to: new Date('2026-10-08T00:00:00.000Z'),
        days: null,
      }),
    );

    expect(result.report.periodFrom.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(result.report.periodTo.toISOString()).toBe('2026-10-08T00:00:00.000Z');
  });

  it('refuses a period that ends before it begins', async () => {
    await expect(
      commands.execute(
        new GenerateReportCommand(owner, true, 'usage', {
          from: new Date('2026-10-08T00:00:00.000Z'),
          to: new Date('2026-10-01T00:00:00.000Z'),
          days: null,
        }),
      ),
    ).rejects.toThrow(ValidationFailedError);
  });

  it('covers the last days of the period the caller names', async () => {
    const result = await commands.execute(
      new GenerateReportCommand(owner, true, 'usage', {
        from: new Date('2026-10-01T00:00:00.000Z'),
        to: new Date('2026-10-08T00:00:00.000Z'),
        days: 3,
      }),
    );

    expect(result.report.periodFrom.toISOString()).toBe('2026-10-05T00:00:00.000Z');
    expect(result.report.periodTo.toISOString()).toBe('2026-10-08T00:00:00.000Z');
  });

  it('refuses a period that is longer than the service counts', async () => {
    await expect(
      commands.execute(
        new GenerateReportCommand(owner, true, 'usage', {
          from: new Date('2026-01-01T00:00:00.000Z'),
          to: new Date('2026-10-01T00:00:00.000Z'),
          days: null,
        }),
      ),
    ).rejects.toThrow(ValidationFailedError);
  });
});
