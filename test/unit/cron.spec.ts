import { nextFire, parseCron } from '../../src/capabilities/task-management/jobs/cron';

describe('the clock a schedule names', () => {
  it('reads the five fields of an expression', () => {
    const expression = parseCron('30 8 * * 1');

    expect(expression?.minutes).toEqual([30]);
    expect(expression?.hours).toEqual([8]);
    expect(expression?.daysOfMonth).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31,
    ]);
    expect(expression?.months).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(expression?.daysOfWeek).toEqual([1]);
    expect(expression?.everyDayOfMonth).toBe(true);
    expect(expression?.everyDayOfWeek).toBe(false);
  });

  it('reads a list, a range and a step', () => {
    expect(parseCron('0,15,30,45 * * * *')?.minutes).toEqual([0, 15, 30, 45]);
    expect(parseCron('0 1-5 * * *')?.hours).toEqual([1, 2, 3, 4, 5]);
    expect(parseCron('*/15 * * * *')?.minutes).toEqual([0, 15, 30, 45]);
    expect(parseCron('0-30/10 * * * *')?.minutes).toEqual([0, 10, 20, 30]);
  });

  it('refuses an expression it cannot read', () => {
    expect(parseCron('0 8 * *')).toBeNull();
    expect(parseCron('0 8 * * * *')).toBeNull();
    expect(parseCron('60 * * * *')).toBeNull();
    expect(parseCron('0 24 * * *')).toBeNull();
    expect(parseCron('0 8 32 * *')).toBeNull();
    expect(parseCron('0 8 * 13 *')).toBeNull();
    expect(parseCron('0 8 * * 7')).toBeNull();
    expect(parseCron('0 8 * * mon')).toBeNull();
    expect(parseCron('0 8 * * ?')).toBeNull();
    expect(parseCron('0 8 * * 5-1')).toBeNull();
    expect(parseCron('0 8 * * 1/0')).toBeNull();
    expect(parseCron('')).toBeNull();
  });

  it('fires at the minute the expression names', () => {
    const expression = parseCron('30 8 * * 1');
    const fire = nextFire(expression as NonNullable<typeof expression>, new Date('2026-10-05T00:00:00.000Z'));

    expect(fire?.toISOString()).toBe('2026-10-05T08:30:00.000Z');
  });

  it('fires on the next day when the minute of today has passed', () => {
    const expression = parseCron('30 8 * * *');
    const fire = nextFire(expression as NonNullable<typeof expression>, new Date('2026-10-05T09:00:00.000Z'));

    expect(fire?.toISOString()).toBe('2026-10-06T08:30:00.000Z');
  });

  it('fires on the next Monday when the Monday of this week has passed', () => {
    const expression = parseCron('0 8 * * 1');
    const fire = nextFire(expression as NonNullable<typeof expression>, new Date('2026-10-05T09:00:00.000Z'));

    expect(fire?.toISOString()).toBe('2026-10-12T08:00:00.000Z');
  });

  it('fires on the day of the month when the day of the week is open', () => {
    const expression = parseCron('0 0 15 * *');
    const fire = nextFire(expression as NonNullable<typeof expression>, new Date('2026-10-01T00:00:00.000Z'));

    expect(fire?.toISOString()).toBe('2026-10-15T00:00:00.000Z');
  });

  it('fires on either the day of the month or the day of the week when both are named', () => {
    const expression = parseCron('0 0 1 * 1');
    const first = nextFire(expression as NonNullable<typeof expression>, new Date('2026-10-01T00:00:00.000Z'));

    expect(first?.toISOString()).toBe('2026-10-05T00:00:00.000Z');
  });

  it('has no next fire for an expression that never fires', () => {
    const expression = parseCron('0 0 31 2 *');
    const fire = nextFire(expression as NonNullable<typeof expression>, new Date('2026-10-01T00:00:00.000Z'));

    expect(fire).toBeNull();
  });
});
