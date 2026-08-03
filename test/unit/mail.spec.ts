import { MailService } from '../../src/capabilities/task-management/reporting/mail.service';
import { MailDisabledError } from '../../src/capabilities/service-runtime/errors/service-error';
import { validateReportEmailRequest } from '../../src/capabilities/task-management/reporting/report-email-request';
import { EmailReportHandler } from '../../src/capabilities/task-management/commands/email-report.handler';
import { EmailReportCommand } from '../../src/capabilities/task-management/commands/email-report.command';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { ServiceConfiguration } from '../../src/capabilities/service-runtime/configuration/configuration';

const configuration = (enabled: boolean): ServiceConfiguration =>
  ({
    mail: { enabled, host: '127.0.0.1', port: 1025, from: 'strata@example.com', secure: false },
  }) as unknown as ServiceConfiguration;

describe('the address the report is sent to', () => {
  it('is the address of the account when the caller names none', () => {
    expect(validateReportEmailRequest(undefined)).toEqual({ to: null });
    expect(validateReportEmailRequest({})).toEqual({ to: null });
  });

  it('is the address the caller names', () => {
    expect(validateReportEmailRequest({ to: 'someone@example.com' }).to).toBe('someone@example.com');
  });

  it('refuses an address that is not an address', () => {
    expect(() => validateReportEmailRequest({ to: 'not-an-address' })).toThrow(ValidationFailedError);
  });

  it('refuses a member it does not have', () => {
    expect(() => validateReportEmailRequest({ cc: 'someone@example.com' })).toThrow(ValidationFailedError);
  });
});

describe('the mail of the service', () => {
  it('does not send when the service does not send', async () => {
    const transport = { send: jest.fn() };
    const mail = new MailService(transport, configuration(false));

    expect(mail.enabled()).toBe(false);
    await expect(mail.send({ to: 'someone@example.com', subject: 'a', text: 'b' })).rejects.toThrow(MailDisabledError);
    expect(transport.send).not.toHaveBeenCalled();
  });

  it('sends the message through the door when the service sends', async () => {
    const transport = { send: jest.fn().mockResolvedValue(undefined) };
    const mail = new MailService(transport, configuration(true));

    await mail.send({ to: 'someone@example.com', subject: 'a', text: 'b' });

    expect(transport.send).toHaveBeenCalledWith({ to: 'someone@example.com', subject: 'a', text: 'b' });
  });
});

describe('the message that carries a report', () => {
  it('carries the link and never the document', async () => {
    const sent: { to: string; subject: string; text: string }[] = [];
    const mail = {
      send: (message: { to: string; subject: string; text: string }) => {
        sent.push(message);
        return Promise.resolve();
      },
    };
    const handler = new EmailReportHandler(
      mail as never,
      {
        deliver: (_reportId: string, _to: string, send: () => Promise<void>) => send(),
      } as never,
    );

    await handler.execute(
      new EmailReportCommand(
        'an-owner',
        'a-report',
        'someone@example.com',
        'http://localhost:3000/api/v1/reports/a-report/file',
      ),
    );

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toBe('someone@example.com');
    expect(sent[0]?.text).toContain('http://localhost:3000/api/v1/reports/a-report/file');
    expect(sent[0]?.text).toContain('is not attached');
  });
});
