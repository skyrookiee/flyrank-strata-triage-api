import { CommandBus } from '@nestjs/cqrs';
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
});
