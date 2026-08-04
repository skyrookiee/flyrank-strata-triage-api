#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

   
                      
  
                                                                          
                                                                       
                                                                         
                                                                             
   
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    'base-url': { type: 'string', default: process.env['STRATA_LOAD_BASE_URL'] ?? 'http://127.0.0.1:3000' },
    out: { type: 'string' },
    help: { type: 'boolean', default: false },
  },
});

if (values.help === true) {
  console.log(`Usage: node tools/contract-check.mjs [options]

Options:
  --base-url <url>  Running service (default http://127.0.0.1:3000)
  --out <path>      Also write the audit output to this file
`);
  process.exit(0);
}

if (!existsSync(join(root, 'README.md'))) {
  console.log('contract: skipped; the project no longer ships README.md');
  process.exit(0);
}

const readme = readFileSync(join(root, 'README.md'), 'utf8');
const inventorySource = readFileSync(join(root, 'test', 'support', 'route-inventory.ts'), 'utf8');

const start = readme.indexOf('<!-- route-contract:start -->');
const end = readme.indexOf('<!-- route-contract:end -->');

if (start === -1 || end === -1 || end <= start) {
  throw new Error('README.md does not carry the route-contract markers');
}

const readmeRoutes = new Set(
  readme
    .slice(start + '<!-- route-contract:start -->'.length, end)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) \/api\/v1/.test(line)),
);

const inventoryRoutes = new Set();
const routePattern = /\{\s*method:\s*'([A-Z]+)',\s*path:\s*'([^']+)'/g;

for (const match of inventorySource.matchAll(routePattern)) {
  inventoryRoutes.add(`${match[1]} ${match[2]}`);
}

const documentUrl = new URL('/docs/openapi.json', values['base-url']);
const response = await fetch(documentUrl);

if (!response.ok) {
  throw new Error(`the OpenAPI document answered ${response.status}`);
}

const document = await response.json();
const openapiRoutes = new Set();
const methods = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'];

for (const [path, operations] of Object.entries(document.paths ?? {})) {
  for (const method of methods) {
    if (typeof operations === 'object' && operations !== null && method in operations) {
      openapiRoutes.add(`${method.toUpperCase()} ${path}`);
    }
  }
}

const failures = [];

function compare(leftName, left, rightName, right) {
  const missing = [...left].filter((route) => !right.has(route)).sort();
  const extra = [...right].filter((route) => !left.has(route)).sort();

  if (missing.length > 0) {
    failures.push(`${leftName} routes missing from ${rightName}: ${missing.join(', ')}`);
  }

  if (extra.length > 0) {
    failures.push(`${rightName} routes not in ${leftName}: ${extra.join(', ')}`);
  }
}

compare('README', readmeRoutes, 'inventory', inventoryRoutes);
compare('inventory', inventoryRoutes, 'OpenAPI', openapiRoutes);
compare('README', readmeRoutes, 'OpenAPI', openapiRoutes);

const lines = [
  `README routes: ${readmeRoutes.size}`,
  `inventory routes: ${inventoryRoutes.size}`,
  `OpenAPI routes: ${openapiRoutes.size}`,
  failures.length === 0 ? 'contract: the three descriptions agree; 0 drift' : 'contract: drift found',
  ...failures.map((failure) => `  ${failure}`),
];

for (const line of lines) {
  console.log(line);
}

if (values.out !== undefined) {
  writeFileSync(values.out, `${lines.join('\n')}\n`, 'utf8');
}

if (failures.length > 0) {
  process.exitCode = 1;
}
