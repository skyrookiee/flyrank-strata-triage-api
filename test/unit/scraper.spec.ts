import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CachingFetcher, HttpFetcher, FetchError } from '../../src/scraper/fetch';
import type { Fetcher, FetchedPage } from '../../src/scraper/fetch';
import { FIXTURE_BASE, FixtureFetcher, fixtureBrokenUrl, fixtureCataloguePages } from '../../src/scraper/fixtures';
import { parseBook, parseCatalogue } from '../../src/scraper/parse';
import { runScraper } from '../../src/scraper/run';
import { bookRecordSchema } from '../../src/scraper/schema';
import type { RunReport } from '../../src/scraper/schema';

const FETCHED_AT = '2026-11-11T00:00:00.000Z';

describe('the catalogue parser', () => {
  it('reads the product links as absolute URLs and removes a duplicate', () => {
    const html = [
      '<h3><a href="book-1/index.html" title="One">One</a></h3>',
      '<h3><a href="/catalogue/book-2/index.html" title="Two">Two</a></h3>',
      '<h3><a href="book-1/index.html#reviews" title="One again">One again</a></h3>',
      '<a href="page-2.html">next</a>',
    ].join('\n');

    expect(parseCatalogue(html, `${FIXTURE_BASE}/page-1.html`)).toEqual([
      `${FIXTURE_BASE}/book-1/index.html`,
      'https://books.toscrape.com/catalogue/book-2/index.html',
    ]);
  });
});

describe('the detail parser', () => {
  async function aBook(index: number): Promise<string> {
    return (await new FixtureFetcher().get(`${FIXTURE_BASE}/book-${index}/index.html`)).body;
  }

  it('reads the eight raw fields and the numeric price', async () => {
    const record = parseBook(
      await aBook(1),
      `${FIXTURE_BASE}/book-1/index.html`,
      `${FIXTURE_BASE}/page-1.html`,
      FETCHED_AT,
    );

    expect(Object.keys(record).sort()).toEqual([
      'availability_text',
      'description',
      'fetched_at',
      'price_gbp',
      'price_text',
      'product_url',
      'rating_text',
      'source_page',
      'title',
    ]);
    expect(record.title).toBe('A Light in the Attic');
    expect(record.price_text).toBe('£10.00');
    expect(record.price_gbp).toBe(10);
    expect(record.availability_text).toContain('In stock');
    expect(record.rating_text).toMatch(/^(One|Two|Three|Four|Five)$/);
    expect(record.description).toContain('fixture book');
  });

  it('stores null for a book with no description rather than inventing text', async () => {
    const record = parseBook(
      await aBook(4),
      `${FIXTURE_BASE}/book-4/index.html`,
      `${FIXTURE_BASE}/page-1.html`,
      FETCHED_AT,
    );

    expect(record.description).toBeNull();
  });

  it('collapses the whitespace of the page and refuses a page without its product block', async () => {
    const record = parseBook(
      await aBook(2),
      `${FIXTURE_BASE}/book-2/index.html`,
      `${FIXTURE_BASE}/page-1.html`,
      FETCHED_AT,
    );

    expect(record.title).toBe('Tipping the Velvet');

    expect(() => parseBook('<html></html>', 'https://example.com/a', 'https://example.com', FETCHED_AT)).toThrow(
      'product block',
    );
  });

  it('validates a record before it is stored', async () => {
    const record = parseBook(
      await aBook(1),
      `${FIXTURE_BASE}/book-1/index.html`,
      `${FIXTURE_BASE}/page-1.html`,
      FETCHED_AT,
    );

    expect(bookRecordSchema.safeParse(record).success).toBe(true);
    expect(bookRecordSchema.safeParse({ ...record, price_gbp: -1 }).success).toBe(false);
    expect(bookRecordSchema.safeParse({ ...record, product_url: 'not-a-url' }).success).toBe(false);
    expect(bookRecordSchema.safeParse({ ...record, description: '' }).success).toBe(false);
  });

  it('refuses a price that carries no number', () => {
    const html = [
      '<div class="product_main">',
      '<h1>A book</h1>',
      '<p class="price_color">free</p>',
      '<p class="instock availability">In stock</p>',
      '<p class="star-rating Three">',
      '</div>',
      '<div id="product_description" class="sub-header"><h2>Product Description</h2></div><p>  A body.  </p>',
    ].join('\n');

    expect(() => parseBook(html, 'https://example.com/a', 'https://example.com', FETCHED_AT)).toThrow('no number');
  });

  it('refuses a product block whose title is empty', () => {
    const html = [
      '<div class="product_main">',
      '<h1>   </h1>',
      '<p class="price_color">£10.00</p>',
      '<p class="instock availability">In stock</p>',
      '<p class="star-rating Three">',
      '</div>',
    ].join('\n');

    expect(() => parseBook(html, 'https://example.com/a', 'https://example.com', FETCHED_AT)).toThrow(
      'empty required field',
    );
  });
});

describe('the polite run', () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'strata-scraper-'));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function theReport(): RunReport {
    return JSON.parse(readFileSync(join(directory, 'run-report.json'), 'utf8')) as RunReport;
  }

  it('produces exactly sixty unique records, and a rerun produces the same sixty', async () => {
    const first = await runScraper(new FixtureFetcher(), {
      cataloguePages: fixtureCataloguePages(),
      outputDirectory: directory,
    });

    expect(first.report.catalogue_pages).toBe(3);
    expect(first.report.discovered).toBe(60);
    expect(first.report.unique_urls).toBe(60);
    expect(first.report.valid).toBe(60);
    expect(first.report.invalid).toBe(0);
    expect(first.report.failed_pages).toBe(0);

    const written = JSON.parse(readFileSync(join(directory, 'books.json'), 'utf8')) as { product_url: string }[];
    expect(written).toHaveLength(60);
    expect(new Set(written.map((book) => book.product_url)).size).toBe(60);

    const second = await runScraper(new FixtureFetcher(), {
      cataloguePages: fixtureCataloguePages(),
      outputDirectory: directory,
    });

    expect(second.report.valid).toBe(60);

    const rewritten = JSON.parse(readFileSync(join(directory, 'books.json'), 'utf8')) as { product_url: string }[];
    expect(rewritten.map((book) => book.product_url).sort()).toEqual(written.map((book) => book.product_url).sort());
    expect(theReport().valid).toBe(60);
  });

  it('skips a page that cannot be fetched and still stores the good records', async () => {
    const result = await runScraper(new FixtureFetcher(), {
      cataloguePages: fixtureCataloguePages(),
      outputDirectory: directory,
      brokenUrl: fixtureBrokenUrl(),
    });

    expect(result.report.valid).toBe(60);
    expect(result.report.failed_pages).toBe(1);
    expect(result.report.errors).toHaveLength(1);
    expect(result.report.errors[0]?.url).toBe(fixtureBrokenUrl());
    expect(result.report.errors[0]?.reason).toContain('404');

    const errors = JSON.parse(readFileSync(join(directory, 'errors.json'), 'utf8')) as unknown[];
    expect(errors).toHaveLength(1);
  });

  it('reads the cached pages on a second run', async () => {
    const cacheDirectory = join(directory, 'cache');
    const options = { cataloguePages: fixtureCataloguePages(), outputDirectory: directory };

    await runScraper(new CachingFetcher(new FixtureFetcher(), cacheDirectory), options);
    const second = await runScraper(new CachingFetcher(new FixtureFetcher(), cacheDirectory), options);

    expect(second.report.cache_hits).toBe(63);
  });

  it('keeps the good record when another detail page does not parse or cannot be fetched', async () => {
    const fixture = new FixtureFetcher();
    const partial: Fetcher = {
      get(url: string): Promise<FetchedPage> {
        if (url.endsWith('/page-1.html')) {
          return Promise.resolve({
            status: 200,
            body: [
              '<h3><a href="book-1/index.html">One</a></h3>',
              '<h3><a href="no-product/index.html">Broken</a></h3>',
              '<h3><a href="missing/index.html">Missing</a></h3>',
            ].join('\n'),
          });
        }

        if (url.endsWith('/no-product/index.html')) {
          return Promise.resolve({ status: 200, body: '<html><body>no product here</body></html>' });
        }

        return fixture.get(url);
      },
      hits: () => 0,
    };

    const result = await runScraper(partial, {
      cataloguePages: [`${FIXTURE_BASE}/page-1.html`],
      outputDirectory: directory,
    });

    expect(result.report.valid).toBe(1);
    expect(result.report.invalid).toBe(1);
    expect(result.report.failed_pages).toBe(1);
    expect(result.report.errors.map((error) => error.reason.split(':')[0])).toEqual(['parse', 'fetch']);
  });
});

describe('the live transport', () => {
  const original = global.fetch;

  afterEach(() => {
    global.fetch = original;
  });

  it('names the scraper, gives the request a ceiling and returns the body', async () => {
    const fetcher = new HttpFetcher(0);
    global.fetch = jest.fn().mockResolvedValue(new Response('<html>ok</html>', { status: 200 }));

    const page = await fetcher.get('https://books.toscrape.com/catalogue/page-1.html');

    expect(page.body).toBe('<html>ok</html>');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://books.toscrape.com/catalogue/page-1.html',
      expect.objectContaining({
        headers: expect.objectContaining({ 'user-agent': expect.stringContaining('StrataInternship-A9') }),
        signal: expect.anything(),
      }),
    );
    expect(fetcher.hits()).toBe(0);
  });

  it('does not retry a page the site says does not exist', async () => {
    const fetcher = new HttpFetcher(0);
    global.fetch = jest.fn().mockResolvedValue(new Response('not found', { status: 404 }));

    await expect(fetcher.get('https://example.com/missing')).rejects.toBeInstanceOf(FetchError);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('tries a server error once more and then gives up', async () => {
    const fetcher = new HttpFetcher(0);
    global.fetch = jest.fn().mockResolvedValue(new Response('broken', { status: 500 }));

    jest.useFakeTimers();

    const expectation = expect(fetcher.get('https://example.com/broken')).rejects.toBeInstanceOf(FetchError);

    await jest.runAllTimersAsync();
    await expectation;

    expect(global.fetch).toHaveBeenCalledTimes(2);

    jest.useRealTimers();
  });

  it('tries a timeout once more and then answers', async () => {
    const fetcher = new HttpFetcher(0);
    const timeout = Object.assign(new Error('aborted'), { name: 'TimeoutError' });
    global.fetch = jest
      .fn()
      .mockRejectedValueOnce(timeout)
      .mockResolvedValueOnce(new Response('<html>after the retry</html>', { status: 200 }));

    jest.useFakeTimers();

    const pending = fetcher.get('https://example.com/slow');
    const expectation = expect(pending).resolves.toMatchObject({ status: 200 });

    await jest.runAllTimersAsync();
    await expectation;

    expect(global.fetch).toHaveBeenCalledTimes(2);

    jest.useRealTimers();
  });

  it('reports a connection failure that is not a timeout once', async () => {
    const fetcher = new HttpFetcher(0);
    global.fetch = jest.fn().mockRejectedValue(new Error('the connection was refused'));

    await expect(fetcher.get('https://example.com/a')).rejects.toThrow('the connection was refused');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('waits between two live requests and adds the hits of the wrapped transport', async () => {
    const fetcher = new HttpFetcher(5);
    global.fetch = jest
      .fn()
      .mockImplementation(() => Promise.resolve(new Response('<html>page</html>', { status: 200 })));

    await fetcher.get('https://example.com/one');
    const started = Date.now();
    await fetcher.get('https://example.com/two');

    expect(Date.now() - started).toBeGreaterThanOrEqual(4);

    const wrapper = new CachingFetcher(
      {
        get: () => Promise.resolve({ status: 200, body: '<html>inner</html>' }),
        hits: () => 2,
      },
      join(tmpdir(), `strata-scraper-cache-${Date.now()}`),
    );

    expect(wrapper.hits()).toBe(2);
  });
});
