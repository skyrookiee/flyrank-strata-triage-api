import { percentile, median, maximum, ninetyFifth } from '../measurement/percentile';

describe('the percentile', () => {
  it('returns zero for an empty sample list', () => {
    expect(percentile([], 0.95)).toBe(0);
    expect(median([])).toBe(0);
    expect(maximum([])).toBe(0);
  });

  it('returns the only sample of a single-sample list', () => {
    expect(percentile([42], 0.5)).toBe(42);
    expect(percentile([42], 0.95)).toBe(42);
    expect(percentile([42], 0)).toBe(42);
  });

  it('reads the median and the ninety-fifth percentile of a hundred samples', () => {
    const samples = Array.from({ length: 100 }, (_, index) => index + 1);

    expect(median(samples)).toBe(50);
    expect(ninetyFifth(samples)).toBe(95);
  });

  it('does not interpolate', () => {
    expect(percentile([1, 2], 0.95)).toBe(2);
  });

  it('clamps a quantile of zero and a quantile of one into the samples', () => {
    const samples = [5, 6, 7];

    expect(percentile(samples, 0)).toBe(5);
    expect(percentile(samples, 1)).toBe(7);
  });

  it('leaves the sample list it was given unchanged', () => {
    const samples = [3, 1, 2];

    percentile(samples, 0.95);

    expect(samples).toEqual([3, 1, 2]);
  });

  it('reads the largest of a sample list', () => {
    expect(maximum([4, 9, 2])).toBe(9);
  });
});
