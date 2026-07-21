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
    });
  });

  it('refuses a body that is not an object', () => {
    expect(() => validateScheduleRequest('a schedule')).toThrow(ValidationFailedError);
    expect(() => validateScheduleRequest(['a schedule'])).toThrow(ValidationFailedError);
  });

  it('refuses a member that is not a field of a schedule request', () => {
    expect(detailsOf({ name: 'report', intervalMinutes: 60, cron: '* * * * *' }).map((detail) => detail.field)).toEqual(
      ['cron'],
    );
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
    expect(detailsOf({ name: 'report' }).map((detail) => detail.field)).toEqual(['intervalMinutes']);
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
