import {
  DEFAULT_REPORT_DAYS,
  MAXIMUM_REPORT_DAYS,
  parseReportPeriod,
  resolveReportPeriod,
} from '../../src/capabilities/task-management/reporting/report-period';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

const NOW = new Date('2026-10-20T12:00:00.000Z');

describe('the period a report covers', () => {
  it('covers the thirty days that ended with the day when the caller names none', () => {
    const period = resolveReportPeriod(parseReportPeriod({}), NOW);

    expect(period.to.toISOString()).toBe('2026-10-21T00:00:00.000Z');
    expect(period.from.toISOString()).toBe('2026-09-21T00:00:00.000Z');
    expect(DEFAULT_REPORT_DAYS).toBe(30);
  });

  it('covers the same period for the whole day, whoever asks and whenever', () => {
    const first = resolveReportPeriod(parseReportPeriod({}), NOW);
    const later = resolveReportPeriod(parseReportPeriod({}), new Date('2026-10-20T23:59:59.000Z'));

    expect(later.from.toISOString()).toBe(first.from.toISOString());
    expect(later.to.toISOString()).toBe(first.to.toISOString());
  });

  it('covers the days the caller names, as whole days', () => {
    const period = resolveReportPeriod(parseReportPeriod({ days: 7 }), NOW);

    expect(period.from.toISOString()).toBe('2026-10-14T00:00:00.000Z');
    expect(period.to.toISOString()).toBe('2026-10-21T00:00:00.000Z');
  });

  it('covers the same days for the whole day, whoever asks and whenever', () => {
    const first = resolveReportPeriod(parseReportPeriod({ days: 7 }), NOW);
    const later = resolveReportPeriod(parseReportPeriod({ days: 7 }), new Date('2026-10-20T23:59:59.000Z'));

    expect(later.from.toISOString()).toBe(first.from.toISOString());
    expect(later.to.toISOString()).toBe(first.to.toISOString());
  });

  it('covers the period the caller names', () => {
    const period = resolveReportPeriod(
      parseReportPeriod({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z' }),
      NOW,
    );

    expect(period.from.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(period.to.toISOString()).toBe('2026-10-08T00:00:00.000Z');
  });

  it('refuses a period that ends before it begins', () => {
    expect(() =>
      resolveReportPeriod(parseReportPeriod({ from: '2026-10-08T00:00:00.000Z', to: '2026-10-01T00:00:00.000Z' }), NOW),
    ).toThrow(ValidationFailedError);
  });

  it('refuses a period that is longer than the service will count', () => {
    expect(() =>
      resolveReportPeriod(parseReportPeriod({ from: '2026-01-01T00:00:00.000Z', to: '2026-10-01T00:00:00.000Z' }), NOW),
    ).toThrow(ValidationFailedError);
    expect(MAXIMUM_REPORT_DAYS).toBe(90);
  });

  it('covers the last days of the period the caller names', () => {
    const period = resolveReportPeriod(
      parseReportPeriod({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-08T00:00:00.000Z', days: 3 }),
      NOW,
    );

    expect(period.from.toISOString()).toBe('2026-10-05T00:00:00.000Z');
    expect(period.to.toISOString()).toBe('2026-10-08T00:00:00.000Z');
  });
});
