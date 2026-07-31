import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe } from './fetch';
import type { Fetcher } from './fetch';
import { parseBook, parseCatalogue } from './parse';
import { bookRecordSchema } from './schema';
import type { BookRecord, ErrorRecord, RunReport } from './schema';

export interface RunOptions {
  readonly cataloguePages: readonly string[];
  readonly outputDirectory: string;
                                                                                 
  readonly brokenUrl?: string;
}

export interface RunResult {
  readonly report: RunReport;
  readonly books: readonly BookRecord[];
}

   
                                                                         
  
                                                                            
                                                                            
                                                                              
                                                                            
       
   
export async function runScraper(fetcher: Fetcher, options: RunOptions): Promise<RunResult> {
  const startedAt = new Date();
  const errors: ErrorRecord[] = [];
  const discovered: string[] = [];
  const sourceByUrl = new Map<string, string>();
  const fetchedAt = startedAt.toISOString();
  let fetched = 0;

  for (const page of options.cataloguePages) {
    try {
      const html = (await fetcher.get(page)).body;

      for (const url of parseCatalogue(html, page)) {
        discovered.push(url);
        sourceByUrl.set(url, page);
      }
    } catch (error) {
      errors.push({ url: page, reason: `catalogue: ${describe(error)}` });
    }
  }

  const unique = [...new Set(discovered)];

  if (options.brokenUrl !== undefined) {
    unique.push(options.brokenUrl);
  }

  const books: BookRecord[] = [];
  let invalid = 0;
  let failed = 0;

  for (const url of unique) {
    let html: string;

    try {
      html = (await fetcher.get(url)).body;
      fetched += 1;
    } catch (error) {
      failed += 1;
      errors.push({ url, reason: `fetch: ${describe(error)}` });
      continue;
    }

    let candidate: BookRecord;

    try {
      candidate = parseBook(html, url, sourceByUrl.get(url) ?? url, fetchedAt);
    } catch (error) {
      invalid += 1;
      errors.push({ url, reason: `parse: ${describe(error)}` });
      continue;
    }

    const checked = bookRecordSchema.safeParse(candidate);

    if (!checked.success) {
      invalid += 1;
      errors.push({ url, reason: `schema: ${checked.error.issues.map((issue) => issue.message).join('; ')}` });
      continue;
    }

    books.push(checked.data);
  }

  books.sort((left, right) => left.product_url.localeCompare(right.product_url));

  const finishedAt = new Date();
  const report: RunReport = {
    started_at: startedAt.toISOString(),
    duration_ms: finishedAt.getTime() - startedAt.getTime(),
    catalogue_pages: options.cataloguePages.length,
    discovered: discovered.length,
    unique_urls: unique.length,
    detail_pages: unique.length,
    cache_hits: fetcher.hits(),
    fetched,
    valid: books.length,
    invalid,
    failed_pages: failed,
    errors,
  };

  writeOutput(options.outputDirectory, books, errors, report);

  return { report, books };
}

function writeOutput(
  directory: string,
  books: readonly BookRecord[],
  errors: readonly ErrorRecord[],
  report: RunReport,
): void {
  mkdirSync(directory, { recursive: true });
  writeFileSync(join(directory, 'books.json'), `${JSON.stringify(books, null, 2)}\n`, 'utf8');
  writeFileSync(join(directory, 'errors.json'), `${JSON.stringify(errors, null, 2)}\n`, 'utf8');
  writeFileSync(join(directory, 'run-report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
}
