export class WindowCounter {
  private readonly seen = new Map<string, number[]>();

  constructor(private readonly windowMs: number) {}

  trackedKeys(): number {
    return this.seen.size;
  }

  record(key: string, now: number): void {
    const moments = this.seen.get(key) ?? [];
    moments.push(now);
    this.seen.set(key, moments);
  }

  moments(key: string, now: number): readonly number[] {
    this.forgetExpired(now);
    return this.seen.get(key) ?? [];
  }

  forget(key: string): void {
    this.seen.delete(key);
  }

  private forgetExpired(now: number): void {
    for (const [key, moments] of this.seen) {
      const kept = moments.filter((moment) => now - moment < this.windowMs);

      if (kept.length === 0) {
        this.seen.delete(key);
      } else if (kept.length !== moments.length) {
        this.seen.set(key, kept);
      }
    }
  }
}
