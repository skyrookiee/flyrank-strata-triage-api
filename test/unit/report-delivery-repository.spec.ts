import type { DataSource } from 'typeorm';
import { ReportDeliveryRepository } from '../../src/capabilities/task-management/reporting/report-delivery.repository';

const ROW = {
  id: 'a-delivery',
  report_id: 'a-report',
  recipient: 'someone@example.com',
  state: 'sending',
  attempts: 1,
  last_attempt_at: new Date('2026-11-11T00:00:00.000Z'),
  sent_at: null,
  failure_reason: null,
  created_at: new Date('2026-11-11T00:00:00.000Z'),
};

function aRepository(results: unknown[][]): { repository: ReportDeliveryRepository; query: jest.Mock } {
  let call = 0;
  const query = jest.fn(() => Promise.resolve(results[call++] ?? []));

  return { repository: new ReportDeliveryRepository({ query } as unknown as DataSource), query };
}

describe('the report delivery repository', () => {
  it('claims a row and answers it, or answers nothing when it may not send', async () => {
    const claimed = aRepository([[], [[ROW], 1]]);
    const row = await claimed.repository.claim(ROW.report_id, ROW.recipient);

    expect(row?.recipient).toBe(ROW.recipient);
    expect(row?.state).toBe('sending');
    expect(claimed.query.mock.calls[0]?.[0]).toContain('ON CONFLICT');

    const busy = aRepository([[], [[], 0]]);
    expect(await busy.repository.claim(ROW.report_id, ROW.recipient)).toBeNull();
  });

  it('reads a row, or answers nothing when it does not exist', async () => {
    const found = aRepository([[ROW]]);
    expect((await found.repository.find(ROW.report_id, ROW.recipient))?.id).toBe(ROW.id);

    const missing = aRepository([[]]);
    expect(await missing.repository.find(ROW.report_id, ROW.recipient)).toBeNull();
  });
});
