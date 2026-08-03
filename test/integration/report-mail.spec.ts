import { CommandBus } from '@nestjs/cqrs';
import { DataSource } from 'typeorm';
import { createApplication } from '../support/application';
import { EmailReportCommand } from '../../src/capabilities/task-management/commands/email-report.command';
import { GenerateReportCommand } from '../../src/capabilities/task-management/commands/generate-report.command';
import { RegisterAccountCommand } from '../../src/capabilities/auth/accounts/registration.command';
import type { OutgoingMessage } from '../../src/capabilities/task-management/reporting/mail.service';

const sent: OutgoingMessage[] = [];

describe('the message that carries a report', () => {
  it('goes out with the link of the report', async () => {
    const application = await createApplication([], {
      mailTransport: {
        send: (message: OutgoingMessage) => {
          sent.push(message);

          return Promise.resolve();
        },
      },
    });
    const commands = application.get(CommandBus);

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-mail@example.com', 'a-long-enough-password'),
    );
    const report = await commands.execute(
      new GenerateReportCommand(registered.id, true, 'usage', { from: null, to: null, days: 30 }),
    );

    const result = await commands.execute(
      new EmailReportCommand(
        registered.id,
        report.report.id,
        'someone@example.com',
        `http://localhost:3000/api/v1/reports/${report.report.id}/file`,
      ),
    );

    expect(result.to).toBe('someone@example.com');
    expect(sent).toHaveLength(1);
    expect(sent[0]?.text).toContain(`/api/v1/reports/${report.report.id}/file`);

    await application.close();
  });

  it('sends nothing for the second request of the same report and address', async () => {
    const messages: OutgoingMessage[] = [];
    const application = await createApplication([], {
      mailTransport: {
        send: (message: OutgoingMessage) => {
          messages.push(message);

          return Promise.resolve();
        },
      },
    });
    const commands = application.get(CommandBus);

    const registered = await commands.execute(
      new RegisterAccountCommand('integration-mail-once@example.com', 'a-long-enough-password'),
    );
    const report = await commands.execute(
      new GenerateReportCommand(registered.id, true, 'usage', { from: null, to: null, days: 30 }),
    );
    const link = `http://localhost:3000/api/v1/reports/${report.report.id}/file`;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      await commands.execute(
        new EmailReportCommand(registered.id, report.report.id, 'once-integration@example.com', link),
      );
    }

    expect(messages).toHaveLength(1);

    const dataSource = application.get(DataSource);
    const rows = await dataSource.query<{ state: string; attempts: number; sent_at: Date | null }[]>(
      'SELECT state, attempts, sent_at FROM report_deliveries WHERE report_id = $1 AND recipient = $2',
      [report.report.id, 'once-integration@example.com'],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.state).toBe('sent');
    expect(rows[0]?.attempts).toBe(1);
    expect(rows[0]?.sent_at).not.toBeNull();

    await application.close();
  });
});
