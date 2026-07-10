import { WindowCounter } from '../../src/capabilities/service-runtime/limits/window-counter';

const KEY = 'ada@example.com';
const OTHER_KEY = 'grace@example.com';
const START = 1_700_000_000_000;

describe('the window counter', () => {
  it('holds the moments of a key that are still inside the window', () => {
    const counter = new WindowCounter(60_000);

    counter.record(KEY, START);
    counter.record(KEY, START + 1_000);

    expect(counter.moments(KEY, START + 1_000)).toEqual([START, START + 1_000]);
  });

  it('forgets the moments that fell out of the window', () => {
    const counter = new WindowCounter(60_000);

    counter.record(KEY, START);

    expect(counter.moments(KEY, START + 60_001)).toEqual([]);
  });

  it('counts the keys separately from one another', () => {
    const counter = new WindowCounter(60_000);

    counter.record(KEY, START);
    counter.record(OTHER_KEY, START);

    expect(counter.moments(KEY, START)).toEqual([START]);
    expect(counter.moments(OTHER_KEY, START)).toEqual([START]);
  });

  it('forgets a key entirely when it is asked to', () => {
    const counter = new WindowCounter(60_000);

    counter.record(KEY, START);
    counter.forget(KEY);

    expect(counter.moments(KEY, START)).toEqual([]);
    expect(counter.trackedKeys()).toBe(0);
  });

  it('does not grow with the number of keys that have ever been seen', () => {
    const counter = new WindowCounter(60_000);

    counter.record(KEY, START);

    expect(counter.trackedKeys()).toBe(1);

    counter.moments(KEY, START + 60_001);

    expect(counter.trackedKeys()).toBe(0);
  });
});
