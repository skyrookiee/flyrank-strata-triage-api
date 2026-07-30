import { describeSchedule } from '../../src/capabilities/task-management/jobs/schedule-words';

describe('what a schedule says about itself', () => {
  it('says a number of minutes in words', () => {
    expect(describeSchedule(1, null)).toBe('every minute');
    expect(describeSchedule(60, null)).toBe('every 60 minutes');
  });

  it('says a clock in words', () => {
    expect(describeSchedule(null, '0 8 * * 1')).toBe('every Monday at 08:00');
    expect(describeSchedule(null, '30 9 * * 0')).toBe('every Sunday at 09:30');
    expect(describeSchedule(null, '0 8 * * *')).toBe('every day at 08:00');
  });

  it('says the expression itself when it cannot put it into words', () => {
    expect(describeSchedule(null, '0 0 1 * *')).toBe('0 0 1 * *');
    expect(describeSchedule(null, 'not a clock')).toBe('not a clock');
  });

  it('says the expression itself when the clock fires more than once an hour', () => {
    expect(describeSchedule(null, '0,30 8 * * *')).toBe('0,30 8 * * *');
  });

  it('says a clock that fires every day in words', () => {
    expect(describeSchedule(null, '0 8 * * *')).toBe('every day at 08:00');
  });
});
