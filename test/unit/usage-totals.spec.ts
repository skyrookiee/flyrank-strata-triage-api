import { repairRate, toUsageTotals } from '../../src/capabilities/ai-triage/usage/usage-totals';

describe('the usage totals', () => {
  it('reports the repair rate as the share of usable answers that needed a repair', () => {
    expect(repairRate(9, 2)).toBe(0.18);
    expect(repairRate(2, 2)).toBe(0.5);
    expect(repairRate(3, 0)).toBe(0);
  });

  it('reports no repair rate when no usable answer was produced', () => {
    expect(repairRate(0, 0)).toBe(0);
  });

  it('excludes the failed attempts from the repair rate', () => {
    expect(repairRate(1, 0)).toBe(0);
  });

  it('carries the counts the aggregate returned', () => {
    const totals = toUsageTotals({
      attempts: 6,
      succeeded: 3,
      repaired: 2,
      failed: 1,
      inputTokens: 3612,
      outputTokens: 517,
      avgDurationMs: 1584,
      p95DurationMs: 3000,
    });

    expect(totals).toEqual({
      attempts: 6,
      succeeded: 3,
      repaired: 2,
      failed: 1,
      inputTokens: 3612,
      outputTokens: 517,
      avgDurationMs: 1584,
      p95DurationMs: 3000,
      repairRate: 0.4,
    });
  });
});
