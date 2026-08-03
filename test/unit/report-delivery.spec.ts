import { ReportDeliveryService } from '../../src/capabilities/task-management/reporting/report-delivery.service';
import type { ReportDeliveryRepository } from '../../src/capabilities/task-management/reporting/report-delivery.repository';

const REPORT = 'a-report';
const TO = 'someone@example.com';

function aService(
  claim: unknown,
  existing: unknown = null,
): {
  service: ReportDeliveryService;
  markSent: jest.Mock;
  markFailed: jest.Mock;
} {
  const markSent = jest.fn().mockResolvedValue(undefined);
  const markFailed = jest.fn().mockResolvedValue(undefined);
  const repository = {
    claim: jest.fn().mockResolvedValue(claim),
    find: jest.fn().mockResolvedValue(existing),
    markSent,
    markFailed,
  } as unknown as ReportDeliveryRepository;

  return { service: new ReportDeliveryService(repository), markSent, markFailed };
}

describe('the delivery of a report link', () => {
  it('sends once and records that it was sent', async () => {
    const { service, markSent } = aService({ state: 'sending' });
    const send = jest.fn().mockResolvedValue(undefined);

    expect(await service.deliver(REPORT, TO, send)).toBe('sent');
    expect(send).toHaveBeenCalledTimes(1);
    expect(markSent).toHaveBeenCalledWith(REPORT, TO);
  });

  it('sends nothing when the row says it was already sent', async () => {
    const { service, markSent } = aService(null, { state: 'sent' });
    const send = jest.fn();

    expect(await service.deliver(REPORT, TO, send)).toBe('already_sent');
    expect(send).not.toHaveBeenCalled();
    expect(markSent).not.toHaveBeenCalled();
  });

  it('sends nothing while another caller is sending the same link', async () => {
    const { service } = aService(null, { state: 'sending' });
    const send = jest.fn();

    expect(await service.deliver(REPORT, TO, send)).toBe('in_flight');
    expect(send).not.toHaveBeenCalled();
  });

  it('records the failure and raises it when the transport refuses', async () => {
    const { service, markFailed } = aService({ state: 'sending' });
    const refused = new Error('the mailbox refused the message');

    await expect(service.deliver(REPORT, TO, () => Promise.reject(refused))).rejects.toBe(refused);
    expect(markFailed).toHaveBeenCalledWith(REPORT, TO, refused.message);
  });

  it('tries a failed delivery again', async () => {
    const { service, markSent } = aService({ state: 'sending' });
    const send = jest.fn().mockResolvedValue(undefined);

    await service.deliver(REPORT, TO, send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(markSent).toHaveBeenCalledTimes(1);
  });
});
