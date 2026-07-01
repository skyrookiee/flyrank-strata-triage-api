#!/usr/bin/env node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

const CAPABILITIES = ['service-runtime', 'auth', 'ai-triage', 'task-management'];

const ALLOWED_IMPORTS = {
  'service-runtime': [],
  auth: ['service-runtime'],
  'ai-triage': ['service-runtime'],
  'task-management': ['auth', 'ai-triage', 'service-runtime'],
};

const STATIC_IMPORT = /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g;
const DYNAMIC_IMPORT = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g;
const QUERY_BUS = /^(QueryBus|query-bus|queryBus)$/;
const COMMAND_BUS = /^(CommandBus|command-bus|commandBus)$/;

function listTypeScriptFiles(directory) {
  const found = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      found.push(...listTypeScriptFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) {
      found.push(full);
    }
  }
  return found;
}

function segments(path) {
  return path.split(/[\\/]/);
}

function capabilityOf(relativePath) {
  const parts = segments(relativePath);
  if (parts[0] === 'capabilities' && parts.length > 2 && CAPABILITIES.includes(parts[1])) {
    return parts[1];
  }
  return null;
}

function isPersistence(relativePath) {
  const parts = segments(relativePath);
  const name = parts[parts.length - 1];
  return parts.includes('persistence') || name.endsWith('.entity.ts') || name.endsWith('.repository.ts');
}

function readImportSpecifiers(source) {
  const specifiers = [];
  for (const pattern of [STATIC_IMPORT, DYNAMIC_IMPORT]) {
    pattern.lastIndex = 0;
    let match = pattern.exec(source);
    while (match !== null) {
      specifiers.push(match[1]);
      match = pattern.exec(source);
    }
  }
  return specifiers;
}

function resolveImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) {
    return null;
  }
  const base = resolve(dirname(fromFile), specifier);
  for (const candidate of [base, `${base}.ts`, join(base, 'index.ts')]) {
    try {
      if (statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
                                            
    }
  }
  return null;
}

export function checkImportGraph(rootDirectory) {
  const root = resolve(rootDirectory);
  const files = listTypeScriptFiles(root);
  const violations = [];
  const edges = new Map();

  for (const file of files) {
    const relativePath = relative(root, file);
    const from = capabilityOf(relativePath);
    const source = readFileSync(file, 'utf8');

    for (const specifier of readImportSpecifiers(source)) {
      const target = resolveImport(file, specifier);
      if (target === null) {
        continue;
      }
      const targetRelative = relative(root, target);
      const to = capabilityOf(targetRelative);
      const importedName = segments(specifier).pop() ?? specifier;
      const fromParts = segments(relativePath);

      if (from !== null && fromParts.includes('commands') && QUERY_BUS.test(importedName)) {
        violations.push({
          rule: 'command-reads',
          message: `"${relativePath}" is a command handler but imports "${importedName}"; a command must not issue a read`,
        });
      }

      if (from !== null && fromParts.includes('queries') && COMMAND_BUS.test(importedName)) {
        violations.push({
          rule: 'query-writes',
          message: `"${relativePath}" is a query handler but imports "${importedName}"; a query must not issue a write`,
        });
      }

      if (from === null || to === null || to === from) {
        continue;
      }

      if (!edges.has(from)) {
        edges.set(from, new Set());
      }
      edges.get(from).add(to);

      if (isPersistence(targetRelative)) {
        violations.push({
          rule: 'cross-capability-persistence',
          message: `capability "${from}" must not import the persistence of capability "${to}" ("${targetRelative}")`,
        });
        continue;
      }

      if (!ALLOWED_IMPORTS[from].includes(to)) {
        violations.push({
          rule: 'import-not-permitted',
          message: `capability "${from}" must not import capability "${to}"; allowed imports are [${ALLOWED_IMPORTS[from].join(', ')}]`,
        });
      }
    }
  }

  violations.push(...findCycles(edges));

  return { files: files.length, edges: edges.size, violations };
}

function findCycles(edges) {
  const violations = [];
  const state = new Map();
  const stack = [];

  const visit = (node) => {
    state.set(node, 'visiting');
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      if (state.get(next) === 'visiting') {
        const start = stack.indexOf(next);
        violations.push({
          rule: 'cycle',
          message: `capability dependency cycle detected: ${[...stack.slice(start), next].join(' -> ')}`,
        });
      } else if (!state.has(next)) {
        visit(next);
      }
    }
    stack.pop();
    state.set(node, 'visited');
  };

  for (const node of edges.keys()) {
    if (!state.has(node)) {
      visit(node);
    }
  }

  return violations;
}

const rootDirectory = process.argv[2] ?? 'src';
const result = checkImportGraph(rootDirectory);

if (result.violations.length > 0) {
  for (const violation of result.violations) {
    console.error(`[${violation.rule}] ${violation.message}`);
  }
  console.error(`import graph check failed with ${result.violations.length} violation(s)`);
  process.exit(1);
}

console.log(`import graph ok: ${result.files} files, ${result.edges} capabilities with outbound imports`);
