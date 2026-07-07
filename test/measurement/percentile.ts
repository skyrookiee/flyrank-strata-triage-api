export function percentile(samples: readonly number[], quantile: number): number {
  if (samples.length === 0) {
    return 0;
  }

  const ordered = [...samples].sort((left, right) => left - right);
  const rank = Math.ceil(samples.length * quantile);
  const index = Math.min(Math.max(rank, 1), ordered.length) - 1;

  return ordered[index] as number;
}

export function median(samples: readonly number[]): number {
  return percentile(samples, 0.5);
}

export function ninetyFifth(samples: readonly number[]): number {
  return percentile(samples, 0.95);
}

export function maximum(samples: readonly number[]): number {
  return samples.length === 0 ? 0 : Math.max(...samples);
}
