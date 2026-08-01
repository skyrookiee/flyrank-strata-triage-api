import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CachingFetcher, HttpFetcher } from './fetch';
import { FIXTURE_BASE, FixtureFetcher, fixtureBrokenUrl, fixtureCataloguePages } from './fixtures';
import { runScraper } from './run';

const LIVE_BASE = 'https://books.toscrape.com/catalogue';

interface Arguments {
  readonly live: boolean;
  readonly broken: boolean;
  readonly outputDirectory: string;
  readonly cacheDirectory: string | null;
}

function readArguments(argv: readonly string[]): Arguments {
  const valueOf = (name: string): string | undefined => {
    const index = argv.indexOf(name);

    return index === -1 ? undefined : argv[index + 1];
  };

  return {
    live: argv.includes('--live'),
    broken: argv.includes('--broken'),
    outputDirectory: valueOf('--out') ?? aScraperDirectory('output') ?? join(tmpdir(), 'strata-scraper-output'),
    cacheDirectory: argv.includes('--no-cache') ? null : (valueOf('--cache') ?? aScraperDirectory('cache') ?? null),
  };
}

   
                                                                              
  
                                                                              
                                                                               
                                                                         
   
function aScraperDirectory(name: string): string | null {
  const directory = join(process.cwd(), 'scraper', name);

  try {
    mkdirSync(directory, { recursive: true });

    return directory;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const arguments_ = readArguments(process.argv.slice(2));
  const pages = arguments_.live ? [1, 2, 3].map((page) => `${LIVE_BASE}/page-${page}.html`) : fixtureCataloguePages();
  const inner = arguments_.live ? new HttpFetcher() : new FixtureFetcher();
  const fetcher = arguments_.cacheDirectory === null ? inner : new CachingFetcher(inner, arguments_.cacheDirectory);

  const { report } = await runScraper(fetcher, {
    cataloguePages: pages,
    outputDirectory: arguments_.outputDirectory,
    ...(arguments_.broken
      ? { brokenUrl: arguments_.live ? `${FIXTURE_BASE}/does-not-exist_9999/index.html` : fixtureBrokenUrl() }
      : {}),
  });

  const target = arguments_.live ? 'the live sandbox' : 'the local fixture';
  console.log(`the run read ${target}`);
  console.log(
    `catalogue_pages=${report.catalogue_pages} discovered=${report.discovered} unique_urls=${report.unique_urls} detail_pages=${report.detail_pages}`,
  );
  console.log(
    `valid=${report.valid} invalid=${report.invalid} failed_pages=${report.failed_pages} cache_hits=${report.cache_hits} duration_ms=${report.duration_ms}`,
  );
  console.log(`books=${join(arguments_.outputDirectory, 'books.json')}`);
  console.log(`report=${join(arguments_.outputDirectory, 'run-report.json')}`);

  if (report.valid === 0) {
    console.error('the run produced no valid records');
    process.exitCode = 1;
  }
}

void main();
