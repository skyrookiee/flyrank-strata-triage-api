import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  CLASSIFICATION_PLACEHOLDERS,
  DECISION_PLACEHOLDERS,
  loadDecisionPromptAsset,
  loadPromptAsset,
} from '../../src/capabilities/ai-triage/prompt/prompt-asset';
import { renderAsset, renderPrompt } from '../../src/capabilities/ai-triage/prompt/prompt-builder';
import { repositoryRoot } from '../support/repository-root';

const workspaceRoot = repositoryRoot();
const sourceRoot = join(workspaceRoot, 'src');

const THE_PLACEHOLDERS = ['TITLE_PLACEHOLDER', 'DESCRIPTION_PLACEHOLDER', 'QUESTION_PLACEHOLDER'];

const THE_PLACEHOLDER_TEXTS = ['{{title}}', '{{description}}', '{{question}}'];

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

function declaresThePlaceholder(source: string, name: string): boolean {
  return new RegExp(`(?:export\\s+)?const\\s+${name}\\s*=`).test(source);
}

function importsThePlaceholder(source: string, name: string): boolean {
  return new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}`).test(source);
}

describe('the placeholders of a prompt are one thing', () => {
  it('finds the file that declares a placeholder and the file that takes it', () => {
    const declares = "const TITLE_PLACEHOLDER = '{{title}}';\n";
    const takes = "import { TITLE_PLACEHOLDER } from './placeholders';\n";

    expect(declaresThePlaceholder(declares, 'TITLE_PLACEHOLDER')).toBe(true);
    expect(declaresThePlaceholder(takes, 'TITLE_PLACEHOLDER')).toBe(false);
    expect(importsThePlaceholder(takes, 'TITLE_PLACEHOLDER')).toBe(true);
    expect(importsThePlaceholder(declares, 'TITLE_PLACEHOLDER')).toBe(false);
  });

  it('declares each placeholder once, in one place', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const spread: string[] = [];

    for (const name of THE_PLACEHOLDERS) {
      const where = files.filter((file) => declaresThePlaceholder(sources.get(file) ?? '', name));

      if (where.length !== 1) {
        spread.push(`${name}: ${where.map((file) => relative(workspaceRoot, file)).join(', ')}`);
      }
    }

    expect(spread).toEqual([]);
  });

  it('writes the text of a placeholder once, in the one file that holds them', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const holders = new Set<string>();

    for (const text of THE_PLACEHOLDER_TEXTS) {
      const where = files.filter((file) => (sources.get(file) ?? '').includes(text));

      expect(where).toHaveLength(1);

      for (const file of where) {
        holders.add(relative(workspaceRoot, file));
      }
    }

    expect(holders.size).toBe(1);
  });

  it('takes every placeholder it uses from the file that holds it', () => {
    const files = serviceFiles(sourceRoot);
    const sources = new Map(files.map((file) => [file, readFileSync(file, 'utf8')]));
    const takers = [
      join(sourceRoot, 'capabilities', 'ai-triage', 'prompt', 'prompt-asset.ts'),
      join(sourceRoot, 'capabilities', 'ai-triage', 'prompt', 'prompt-builder.ts'),
      join(sourceRoot, 'capabilities', 'ai-triage', 'decision', 'decision-operation.ts'),
    ];

    for (const taker of takers) {
      const source = sources.get(taker) ?? '';

      for (const name of THE_PLACEHOLDERS) {
        if (!source.includes(name)) {
          continue;
        }

        expect(importsThePlaceholder(source, name)).toBe(true);
      }
    }
  });

  it('substitutes every placeholder the classification prompt declares', () => {
    const rendered = renderPrompt(loadPromptAsset(), { title: 'A task', description: 'A body' });

    for (const placeholder of CLASSIFICATION_PLACEHOLDERS.input) {
      expect(rendered.userPrompt).not.toContain(placeholder);
    }

    expect(rendered.userPrompt).toContain('A task');
    expect(rendered.userPrompt).toContain('A body');
  });

  it('substitutes every placeholder the decision prompt declares', () => {
    const rendered = renderAsset(loadDecisionPromptAsset(), {
      '{{question}}': 'Is it worth it?',
      '{{title}}': 'A task',
      '{{description}}': 'A body',
    });

    for (const placeholder of DECISION_PLACEHOLDERS.input) {
      expect(rendered.userPrompt).not.toContain(placeholder);
    }

    expect(rendered.userPrompt).toContain('Is it worth it?');
    expect(rendered.userPrompt).toContain('A task');
    expect(rendered.userPrompt).toContain('A body');
  });
});
