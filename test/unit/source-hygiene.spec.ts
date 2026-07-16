import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();

const SOURCE_DIRECTORIES = ['src', 'test'];

function filesUnder(directory: string, out: string[] = []): string[] {
  for (const name of readdirSync(join(workspaceRoot, directory))) {
    const path = join(directory, name);

    if (statSync(join(workspaceRoot, path)).isDirectory()) {
      filesUnder(path, out);
      continue;
    }

    out.push(path);
  }

  return out;
}

const source = filesUnder('src');
const everything = SOURCE_DIRECTORIES.flatMap((directory) => filesUnder(directory));

describe('the source tree', () => {
  it('holds no compiled file beside its source', () => {
    const compiled = everything
      .filter((path) => path.endsWith('.ts'))
      .filter((path) => existsSync(join(workspaceRoot, path.replace(/\.ts$/, '.js'))))
      .map((path) => path.replace(/\.ts$/, '.js'));

    expect(compiled).toEqual([]);
  });

  it('exports nothing that nothing mentions', () => {
    const bodies = new Map(everything.map((path) => [path, readFileSync(join(workspaceRoot, path), 'utf8')]));
    const dead: string[] = [];

    for (const path of source) {
      const body = bodies.get(path) ?? '';

      for (const match of body.matchAll(/^export (?:async )?(?:function|const|class|enum|interface|type) (\w+)/gm)) {
        const name = match[1] ?? '';
        const mentions = [...bodies.values()].filter((other) => new RegExp(`\\b${name}\\b`).test(other)).length;
        const uses = (bodies.get(path) ?? '').match(new RegExp(`\\b${name}\\b`, 'g'))?.length ?? 0;

        if (mentions === 1 && uses <= 1) {
          dead.push(`${path}: ${name}`);
        }
      }
    }

    expect(dead).toEqual([]);
  });
});
