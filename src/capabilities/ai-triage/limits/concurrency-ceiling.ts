   
                                             
  
                                                                             
                                                                            
                                                                            
                                                                             
         
   
export class ConcurrencyCeiling {
  private readonly limit: number;
  private readonly waiters: (() => void)[] = [];
  private running = 0;

  constructor(limit: number) {
    this.limit = limit;
  }

  inFlight(): number {
    return this.running;
  }

  async run<T>(work: () => Promise<T>): Promise<T> {
    await this.acquire();

    try {
      return await work();
    } finally {
      this.release();
    }
  }

  private async acquire(): Promise<void> {
    if (this.running < this.limit) {
      this.running += 1;
      return;
    }

    await new Promise<void>((resolve) => {
      this.waiters.push(resolve);
    });
  }

  private release(): void {
    const next = this.waiters.shift();

    if (next === undefined) {
      this.running -= 1;
      return;
    }

    next();
  }
}
