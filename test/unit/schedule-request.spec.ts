import { validateScheduleRequest } from '../../src/capabilities/task-management/jobs/schedule-request';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

describe('the schedule request', () => {
  function detailsOf(body: unknown): readonly { field: string; message: string }[] {
    try {
      validateScheduleRequest(body);
    } catch (error) {
      return (error as ValidationFailedError).details ?? [];
    }

    return [];
  }

  it('accepts the schedule the caller names', () => {
    expect(validateScheduleRequest({ name: 'report', intervalMinutes: 1440 })).toEqual({
      name: 'report',
      intervalMinutes: 1440,
      cron: null,
      deliver: 'none',
    });
  });

  it('accepts the clock the schedule names', () => {
    expect(validateScheduleRequest({ name: 'report', cron: '0 8 * * 1' })).toEqual({
      name: 'report',
      intervalMinutes: null,
      cron: '0 8 * * 1',
      deliver: 'none',
    });
  });

  it('accepts what the schedule does with the report it makes', () => {
    expect(validateScheduleRequest({ name: 'report', intervalMinutes: 60, deliver: 'email' })).toEqual({
      name: 'report',
      intervalMinutes: 60,
      cron: null,
      deliver: 'email',
    });
  });

  it('refuses a delivery it does not know', () => {
    expect(
      detailsOf({ name: 'report', intervalMinutes: 60, deliver: 'carrier-pigeon' }).map((detail) => detail.field),
    ).toEqual(['deliver']);
  });

  it('refuses a schedule that names both a number of minutes and a clock', () => {
    expect(detailsOf({ name: 'report', intervalMinutes: 60, cron: '0 8 * * 1' }).map((detail) => detail.field)).toEqual(
      ['cron'],
    );
  });

  it('refuses a clock it cannot read', () => {
    expect(detailsOf({ name: 'report', cron: 'every Monday' }).map((detail) => detail.field)).toEqual(['cron']);
  });

  it('refuses a schedule that names neither a number of minutes nor a clock', () => {
    expect(detailsOf({ name: 'report', intervalMinutes: 0 }).map((detail) => detail.field)).toEqual([
      'intervalMinutes',
    ]);
  });

  it('refuses a body that is not an object', () => {
    expect(() => validateScheduleRequest('a schedule')).toThrow(ValidationFailedError);
    expect(() => validateScheduleRequest(['a schedule'])).toThrow(ValidationFailedError);
  });

  it('refuses a member that is not a field of a schedule request', () => {
    expect(
      detailsOf({ name: 'report', intervalMinutes: 60, digest: 'a digest' }).map((detail) => detail.field),
    ).toEqual(['digest']);
  });

  it('refuses a schedule with no name', () => {
    expect(detailsOf({ intervalMinutes: 60 }).map((detail) => detail.field)).toEqual(['name']);
  });

  it('refuses a name that is not one the service knows', () => {
    expect(detailsOf({ name: 'digest', intervalMinutes: 60 }).map((detail) => detail.field)).toEqual(['name']);
  });

  it('refuses an interval that is not a number of minutes', () => {
    expect(detailsOf({ name: 'report', intervalMinutes: 0 }).map((detail) => detail.field)).toEqual([
      'intervalMinutes',
    ]);
    expect(detailsOf({ name: 'report', intervalMinutes: 1.5 }).map((detail) => detail.field)).toEqual([
      'intervalMinutes',
    ]);
    expect(detailsOf({ name: 'report', intervalMinutes: '60' }).map((detail) => detail.field)).toEqual([
      'intervalMinutes',
    ]);
    expect(detailsOf({ name: 'report', intervalMinutes: 0 }).map((detail) => detail.field)).toEqual([
      'intervalMinutes',
    ]);
  });

  it('refuses an interval that is longer than the service will keep', () => {
    expect(detailsOf({ name: 'report', intervalMinutes: 60 * 24 * 30 + 1 }).map((detail) => detail.field)).toEqual([
      'intervalMinutes',
    ]);
  });

  it('names every offending member in one refusal', () => {
    expect(
      detailsOf({ name: 'digest', intervalMinutes: 0 })
        .map((detail) => detail.field)
        .sort(),
    ).toEqual(['intervalMinutes', 'name']);
  });
});
