import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryRoot } from './repository-root';

const workspaceRoot = repositoryRoot();

const DEFAULT_MANIFEST = { name: 'strata-application-copy', version: '0.0.0', private: true };

export function anApplicationCopy(name: string, manifest: unknown = DEFAULT_MANIFEST): string {
  const root = join(workspaceRoot, 'tmp', name);
  mkdirSync(root, { recursive: true });
  cpSync(join(workspaceRoot, 'dist'), join(root, 'dist'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify(manifest), 'utf8');

  return root;
}

export function hideTheManifests(root: string): string {
  const preload = join(root, 'hide-manifests.cjs');

  writeFileSync(
    preload,
    [
      '// The manifests are hidden from the process, so that the loader that walks',
      '// up from the compiled directory finds none of them.',
      "const fs = require('node:fs');",
      '',
      'const existsSync = fs.existsSync;',
      '',
      "fs.existsSync = (target) => (String(target).endsWith('package.json') ? false : existsSync(target));",
      '',
    ].join('\n'),
    'utf8',
  );

  return `--require "${preload.replace(/\\/g, '/')}"`;
}

export function remove(root: string): void {
  rmSync(root, { recursive: true, force: true });
}
