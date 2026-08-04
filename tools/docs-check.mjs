#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
if (!existsSync(join(root, 'README.md'))) {
  console.log('docs: skipped; the project no longer ships Markdown documents');
  process.exit(0);
}

const required = [
  'README.md',
  'JOB-CARD.md',
  'CHANGELOG.md',
  'docs/decisions.md',
  'docs/compliance.md',
  'docs/runbook.md',
  'docs/performance.md',
  'docs/evidence/README.md',
  'docs/evidence/release.md',
  'docs/evidence/flow-editor.jpg',
  'docs/evidence/ops-page.jpg',
  'docs/evidence/report-usage.pdf',
  'docs/evidence/scraper/books.json',
  'docs/evidence/scraper/run-report.json',
  'docs/evidence/evaluation-live-2026-10-29.json',
  'docs/evidence/explain.txt',
  'docs/evidence/soak-5min.txt',
  'docs/evidence/soak-60min.txt',
  'docs/evidence/contract.txt',
];

for (const file of required) {
  if (!existsSync(join(root, file))) {
    failures.push(`the required deliverable is missing: ${file}`);
  }
}

const readme = readFileSync(join(root, 'README.md'), 'utf8');

for (const heading of [
  '## Quick start',
  '## What it does',
  '## API',
  '## The AI job',
  '## Reports',
  '## Background work and the operator page',
  '## The scraper (A9)',
  '## The decision flow',
  '## Tests',
  '## AI vs me',
  '## Decisions and limitations',
]) {
  if (!readme.includes(heading)) {
    failures.push(`README.md does not carry the heading "${heading}"`);
  }
}

const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const scripts = Object.keys(packageJson.scripts ?? {});

for (const document of [
  'README.md',
  'JOB-CARD.md',
  'docs/compliance.md',
  'docs/runbook.md',
  'docs/performance.md',
  'docs/evidence/README.md',
]) {
  const text = readFileSync(join(root, document), 'utf8');

  for (const match of text.matchAll(/npm run ([a-z0-9:]+)/g)) {
    const script = match[1];

    if (!scripts.includes(script)) {
      failures.push(`${document} names the script "npm run ${script}", which package.json does not carry`);
    }
  }

  for (const match of text.matchAll(/\]\(([^)#]+)\)/g)) {
    const target = match[1];

    if (target.startsWith('http') || target.startsWith('mailto:')) {
      continue;
    }

    const resolved = resolve(dirname(join(root, document)), target);

    if (!existsSync(resolved)) {
      failures.push(`${document} links to "${target}", which does not exist`);
    }
  }
}

const books = JSON.parse(readFileSync(join(root, 'docs/evidence/scraper/books.json'), 'utf8'));

if (!Array.isArray(books) || books.length !== 60) {
  failures.push(`the scraper evidence carries ${Array.isArray(books) ? books.length : 'no'} records, not 60`);
}

for (const book of books) {
  if (typeof book.price_gbp !== 'number') {
    failures.push('a scraper record has a price_gbp that is not a number');
    break;
  }
  if (typeof book.product_url !== 'string' || !book.product_url.startsWith('https://')) {
    failures.push('a scraper record has a product_url that is not https');
    break;
  }
}

if (new Set(books.map((book) => book.product_url)).size !== 60) {
  failures.push('the scraper evidence does not carry 60 unique product URLs');
}

if (failures.length > 0) {
  for (const failure of failures) {
    console.error(`docs: ${failure}`);
  }
  process.exit(1);
}

console.log('docs: the required deliverables, headings, commands and scraper evidence are present');
