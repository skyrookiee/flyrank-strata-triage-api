import { repairRate, toUsageTotals, tokensPerThousand } from '../../src/capabilities/ai-triage/usage/usage-totals';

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
      inputTokensPerThousand: 602000,
      outputTokensPerThousand: 86167,
      totalTokensPerThousand: 688167,
    });
  });

  it('reports the spend per thousand requests', () => {
    expect(tokensPerThousand(1000, 1)).toBe(1_000_000);
    expect(tokensPerThousand(1000, 1000)).toBe(1000);
    expect(tokensPerThousand(0, 1000)).toBe(0);
  });

  it('reports no spend when the window held no requests', () => {
    expect(tokensPerThousand(500, 0)).toBe(0);
  });
});
