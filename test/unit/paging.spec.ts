import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import { parseTaskListing } from '../../src/capabilities/task-management/task-request';
import { parseWorkflowListing } from '../../src/capabilities/task-management/workflow-request';
import { parseReportListing } from '../../src/capabilities/task-management/reporting/report-listing';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const sourceRoot = join(workspaceRoot, 'src');

const THE_PAGING_RULE = [
  'DEFAULT_PAGE',
  'DEFAULT_PAGE_SIZE',
  'MAXIMUM_PAGE_SIZE',
  'WHOLE_NUMBER',
  'aWholeNumber',
  'aNumber',
  'aSingleValue',
];

function serviceFiles(directory: string): string[] {
  const found: string[] = [];

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);

    if (entry.isDirectory()) {
      found.push(...serviceFiles(path));
    } else if (entry.name.endsWith('.ts')) {
      found.push(path);
    }
  }

  return found;
}

function declares(source: string, name: string): boolean {
  return new RegExp(`^(?:export )?(?:const|function) ${name}\\b`, 'm').test(source);
}

function refusalsOf(listing: (query: unknown) => unknown, query: Record<string, unknown>): string[] {
  try {
    listing(query);

    return [];
  } catch (error) {
    if (!(error instanceof ValidationFailedError)) {
      throw error;
    }

    return (error.details ?? []).map((detail) => `${detail.field}: ${detail.message}`);
  }
}

describe('the page a caller asks for is read one way', () => {
  it('finds the files that declare the paging rule', () => {
    const source = ['const DEFAULT_PAGE = 1;', '', 'function aNumber(): number {', '  return DEFAULT_PAGE;', '}'].join(
      '\n',
    );

    expect(declares(source, 'DEFAULT_PAGE')).toBe(true);
    expect(declares(source, 'aNumber')).toBe(true);
    expect(declares(source, 'aWholeNumber')).toBe(false);
  });

  it('declares the paging rule once, in one place', () => {
    const files = serviceFiles(sourceRoot);
    const homes = new Map<string, string[]>();

    for (const name of THE_PAGING_RULE) {
      const where = files.filter((file) => declares(readFileSync(file, 'utf8'), name));

      homes.set(
        name,
        where.map((file) => relative(workspaceRoot, file)),
      );
    }

    const spread = [...homes.entries()].filter(([, where]) => where.length !== 1);
    const places = new Set([...homes.values()].map((where) => where[0]));

    expect(spread).toEqual([]);
    expect(places.size).toBe(1);
  });

  it('reads a page the same way in every listing', () => {
    const listings = [parseTaskListing, parseWorkflowListing, parseReportListing];

    for (const listing of listings) {
      expect(refusalsOf(listing, { page: '0' })).toEqual(['page: must be at least 1']);
      expect(refusalsOf(listing, { pageSize: '0' })).toEqual(['pageSize: must be at least 1']);
      expect(refusalsOf(listing, { pageSize: '101' })).toEqual(['pageSize: must be at most 100']);
      expect(refusalsOf(listing, { page: 'abc' })).toEqual(['page: must be a whole number']);
      expect(refusalsOf(listing, { page: '1.5' })).toEqual(['page: must be a whole number']);
      expect(refusalsOf(listing, { page: ['1', '2'] })).toEqual(['page: must be a single value']);
    }
  });

  it('carries a page of twenty when the caller names none', () => {
    for (const listing of [parseTaskListing, parseWorkflowListing, parseReportListing]) {
      expect(listing({})).toMatchObject({ page: 1, pageSize: 20 });
    }
  });
});
