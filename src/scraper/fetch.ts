import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface FetchedPage {
  readonly status: number;
  readonly body: string;
}

export interface Fetcher {
  get(url: string): Promise<FetchedPage>;
                                                                           
  hits(): number;
}

export class FetchError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'FetchError';
  }
}

const USER_AGENT = 'StrataInternship-A9/1.0 (+https://example.com/strata; polite scraper)';
const DEFAULT_DELAY_MS = 500;
const DEFAULT_TIMEOUT_MS = 10_000;

   
                                                      
  
                                                                           
                                                                             
                                                                         
                                                                    
   
export class HttpFetcher implements Fetcher {
  private lastRequestAt = 0;
  private cacheHits = 0;

  constructor(
    private readonly delayMs: number = DEFAULT_DELAY_MS,
    private readonly timeoutMs: number = DEFAULT_TIMEOUT_MS,
  ) {}

  async get(url: string): Promise<FetchedPage> {
    for (let attempt = 1; ; attempt += 1) {
      await this.wait();
      this.lastRequestAt = Date.now();

      try {
        const response = await fetch(url, {
          headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        if (response.status >= 500 && attempt === 1) {
          await this.pause(1000);
          continue;
        }

        if (!response.ok) {
          throw new FetchError(`the page answered ${response.status}`, response.status);
        }

        return { status: response.status, body: await response.text() };
      } catch (error) {
        if (isTimeout(error) && attempt === 1) {
          await this.pause(1000);
          continue;
        }

        if (error instanceof FetchError) {
          throw error;
        }

        throw new FetchError(describe(error), null);
      }
    }
  }

  hits(): number {
    return this.cacheHits;
  }

  private async wait(): Promise<void> {
    const elapsed = Date.now() - this.lastRequestAt;

    if (this.lastRequestAt !== 0 && elapsed < this.delayMs) {
      await this.pause(this.delayMs - elapsed);
    }
  }

  private pause(milliseconds: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
  }
}

   
                                                                            
                              
  
                                                                         
   
export class CachingFetcher implements Fetcher {
  private cacheHits = 0;

  constructor(
    private readonly inner: Fetcher,
    private readonly directory: string,
  ) {}

  async get(url: string): Promise<FetchedPage> {
    const path = join(this.directory, `${createHash('sha256').update(url).digest('hex')}.html`);

    try {
      const cached = readFileSync(path, 'utf8');
      this.cacheHits += 1;

      return { status: 200, body: cached };
    } catch {
                        
    }

    const page = await this.inner.get(url);

    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, page.body, 'utf8');

    return page;
  }

  hits(): number {
    return this.cacheHits + this.inner.hits();
  }
}

export function isTimeout(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'TimeoutError';
}

export function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
