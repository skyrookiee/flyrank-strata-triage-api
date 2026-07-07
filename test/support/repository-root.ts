import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

export function repositoryRoot(): string {
  let current = __dirname;

  for (;;) {
    if (existsSync(join(current, 'package.json'))) {
      return current;
    }

    const parent = dirname(current);

    if (parent === current) {
      throw new Error(`no package manifest was found above "${__dirname}"`);
    }

    current = parent;
  }
}

export const migrationsDirectory = join(
  repositoryRoot(),
  'src',
  'capabilities',
  'service-runtime',
  'persistence',
  'migrations',
);
