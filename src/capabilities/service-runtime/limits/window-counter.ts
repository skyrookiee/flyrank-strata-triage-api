   
                                                    
  
                                                                              
                                                                             
                                                                              
                                             
   
export class WindowCounter {
  private readonly seen = new Map<string, number[]>();

  constructor(
    private readonly windowMs: number,
    private readonly maximumKeys = 10_000,
  ) {}

  trackedKeys(): number {
    return this.seen.size;
  }

  record(key: string, now: number): void {
    const moments = this.seen.get(key) ?? [];
    moments.push(now);
    this.touch(key, moments);
    this.evict();
  }

  moments(key: string, now: number): readonly number[] {
    this.forgetExpired(now);

    const moments = this.seen.get(key);

    if (moments === undefined) {
      return [];
    }

    this.touch(key, moments);

    return moments;
  }

  forget(key: string): void {
    this.seen.delete(key);
  }

  private touch(key: string, moments: number[]): void {
    this.seen.delete(key);
    this.seen.set(key, moments);
  }

  private evict(): void {
    while (this.seen.size > this.maximumKeys) {
      const oldest = this.seen.keys().next().value;

      if (oldest === undefined) {
        return;
      }

      this.seen.delete(oldest);
    }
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
