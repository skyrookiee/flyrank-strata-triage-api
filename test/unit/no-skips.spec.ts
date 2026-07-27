import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const testRoot = join(workspaceRoot, 'test');

                                               
const SKIPS = [/\bdescribe\.skip\b/, /\bit\.skip\b/, /\bxdescribe\b/, /\bxit\b/, /\btest\.skip\b/];

   
                                
  
                                                                         
                                                                          
                                                                  
   
const REASON = /\/\/\s*skip:/;

function specFiles(directory: string): string[] {
  const found: string[] = [];

  for (const name of readdirSync(directory)) {
    const path = join(directory, name);

    if (statSync(path).isDirectory()) {
      found.push(...specFiles(path));
      continue;
    }

    if (name.endsWith('.spec.ts')) {
      found.push(path);
    }
  }

  return found;
}

function skipsWithoutAReason(source: string): string[] {
  const lines = source.split(/\r?\n/);
  const offenders: string[] = [];

  for (const [index, line] of lines.entries()) {
    if (!SKIPS.some((skip) => skip.test(line))) {
      continue;
    }

    const before = lines[index - 1] ?? '';

    if (!REASON.test(before)) {
      offenders.push(`${index + 1}: ${line.trim()}`);
    }
  }

  return offenders;
}

describe('the suites of the repository', () => {
  it('has no suite that is skipped without saying why', () => {
    const offenders: string[] = [];

    for (const file of specFiles(testRoot)) {
      const source = readFileSync(file, 'utf8');

      for (const offender of skipsWithoutAReason(source)) {
        offenders.push(`${relative(workspaceRoot, file)} ${offender}`);
      }
    }

    expect(offenders).toEqual([]);
  });
});
