import { parseUsageWindow, resolveWindow } from '../../src/capabilities/ai-triage/usage/usage-window';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

const NOW = new Date('2026-10-25T09:20:00.000Z');

describe('the usage window', () => {
  it('covers the thirty days that end at the request when no bound was supplied', () => {
    const window = resolveWindow(parseUsageWindow({}), NOW);

    expect(window.to.toISOString()).toBe('2026-10-25T09:20:00.000Z');
    expect(window.from.toISOString()).toBe('2026-09-25T09:20:00.000Z');
  });

  it('keeps the two bounds the caller supplied', () => {
    const window = resolveWindow(
      parseUsageWindow({ from: '2026-10-01T00:00:00.000Z', to: '2026-10-25T09:20:00.000Z' }),
      NOW,
    );

    expect(window.from.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(window.to.toISOString()).toBe('2026-10-25T09:20:00.000Z');
  });

  it('takes the request as the upper bound when only the lower one was supplied', () => {
    const window = resolveWindow(parseUsageWindow({ from: '2026-10-01T00:00:00.000Z' }), NOW);

    expect(window.from.toISOString()).toBe('2026-10-01T00:00:00.000Z');
    expect(window.to.toISOString()).toBe('2026-10-25T09:20:00.000Z');
  });

  it('reads a bound that carries an offset as the instant it names', () => {
    const window = resolveWindow(parseUsageWindow({ from: '2026-10-01T02:00:00+02:00' }), NOW);

    expect(window.from.toISOString()).toBe('2026-10-01T00:00:00.000Z');
  });

  it('refuses a bound that is not a timestamp', () => {
    expect(() => parseUsageWindow({ from: 'yesterday' })).toThrow(ValidationFailedError);
    expect(() => parseUsageWindow({ to: 'not-a-timestamp' })).toThrow(ValidationFailedError);
  });

  it('names the bound it refused', () => {
    const failure = (() => {
      try {
        parseUsageWindow({ from: 'yesterday' });
      } catch (error) {
        return error as ValidationFailedError;
      }
      throw new Error('the malformed bound was accepted');
    })();

    expect(failure.details?.map((detail) => detail.field)).toEqual(['from']);
  });

  it('refuses a bound that is not a single value', () => {
    const failure = (() => {
      try {
        parseUsageWindow({ from: ['2026-10-01T00:00:00.000Z', '2026-10-02T00:00:00.000Z'] });
      } catch (error) {
        return error as ValidationFailedError;
      }
      throw new Error('the repeated bound was accepted');
    })();

    expect(failure.details?.map((detail) => detail.field)).toEqual(['from']);
  });

  it('refuses a parameter the window does not accept and names it', () => {
    const failure = (() => {
      try {
        parseUsageWindow({ ownerId: '7c9e6679-7425-40de-944b-e07fc1f90ae7' });
      } catch (error) {
        return error as ValidationFailedError;
      }
      throw new Error('the unknown parameter was accepted');
    })();

    expect(failure.details?.map((detail) => detail.field)).toEqual(['ownerId']);
  });

  it('refuses a window whose lower bound is not strictly earlier than its upper bound', () => {
    expect(() =>
      resolveWindow(parseUsageWindow({ from: '2026-10-25T09:20:00.000Z', to: '2026-10-25T09:20:00.000Z' }), NOW),
    ).toThrow(ValidationFailedError);

    expect(() =>
      resolveWindow(parseUsageWindow({ from: '2026-10-26T00:00:00.000Z', to: '2026-10-25T00:00:00.000Z' }), NOW),
    ).toThrow(ValidationFailedError);
  });

  it('refuses a query that is not an object', () => {
    expect(() => parseUsageWindow('from')).toThrow(ValidationFailedError);
  });
});
