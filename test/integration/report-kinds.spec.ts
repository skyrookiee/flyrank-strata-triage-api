import { CommandBus } from '@nestjs/cqrs';
import { createApplication } from '../support/application';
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
});
