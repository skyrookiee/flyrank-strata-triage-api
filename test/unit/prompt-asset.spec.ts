import { mkdtempSync, writeFileSync } from 'node:fs';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, parse } from 'node:path';
import {
  PromptAssetError,
  loadPromptAsset,
  readPromptAsset,
} from '../../src/capabilities/ai-triage/prompt/prompt-asset';

const VALID_ASSET = [
  '# Role',
  '',
  'You classify one task, whose title is written as `{{title}}`.',
  '',
  '# Input',
  'title: {{title}}',
  'description: {{description}}',
  '',
].join('\n');

function temporaryDirectory(): string {
  return mkdtempSync(join(tmpdir(), 'strata-prompt-asset-'));
}

function anAssetDirectory(content: string, name = 'asset.txt'): string {
  const directory = temporaryDirectory();
  writeFileSync(join(directory, name), content, 'utf8');

  return directory;
}

describe('the prompt asset loader', () => {
  it('loads a valid asset', () => {
    const asset = readPromptAsset(anAssetDirectory(VALID_ASSET));

    expect(asset.systemPrompt).toContain('# Role');
    expect(asset.userPromptTemplate).toContain('# Input');
  });

  it('derives the version from the base name of the file it found', () => {
    const asset = readPromptAsset(anAssetDirectory(VALID_ASSET, 'prompt.v2.txt'));

    expect(asset.version).toBe('prompt.v2');
  });

  it('splits the asset at the input-section heading', () => {
    const asset = readPromptAsset(anAssetDirectory(VALID_ASSET));
    const heading = VALID_ASSET.indexOf('# Input');

    expect(asset.systemPrompt).toBe(VALID_ASSET.slice(0, heading));
    expect(asset.userPromptTemplate).toBe(VALID_ASSET.slice(heading));
  });

  it('refuses a directory that does not exist, naming the location it looked at', () => {
    const directory = join(temporaryDirectory(), 'absent');

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow(directory);
  });

  it('refuses a directory that holds no asset, naming the location it looked at', () => {
    const directory = temporaryDirectory();

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow(directory);
  });

  it('refuses a directory that holds more than one asset, naming the location it looked at', () => {
    const directory = temporaryDirectory();
    writeFileSync(join(directory, 'first.txt'), VALID_ASSET, 'utf8');
    writeFileSync(join(directory, 'second.txt'), VALID_ASSET, 'utf8');

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow(directory);
  });

  it('refuses an asset it cannot read, naming the location it looked at', () => {
    const directory = temporaryDirectory();
    const file = join(directory, 'asset.txt');
    writeFileSync(file, VALID_ASSET, 'utf8');

    const read = fs.readFileSync;
    const refused = jest.spyOn(fs, 'readFileSync').mockImplementation((target, options) => {
      if (target === file) {
        throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
      }
      return read(target, options);
    });

    try {
      expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
      expect(() => readPromptAsset(directory)).toThrow(file);
    } finally {
      refused.mockRestore();
    }
  });

  it('refuses an asset with no input section, naming the location it looked at', () => {
    const directory = anAssetDirectory('# Role\n\nNothing else.\n', 'broken.txt');
    const file = join(directory, 'broken.txt');

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow(file);
    expect(() => readPromptAsset(directory)).toThrow('# Input');
  });

  it('refuses an asset with no title placeholder before the input section, naming the placeholder', () => {
    const directory = anAssetDirectory('# Role\n\nNo placeholder here.\n\n# Input\ntitle: {{title}}\n');

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow('{{title}}');
  });

  it('refuses an asset with no title placeholder in the input section, naming the placeholder', () => {
    const directory = anAssetDirectory('# Role\n\nWritten as `{{title}}`.\n\n# Input\ndescription: {{description}}\n');

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow('{{title}}');
  });

  it('refuses an asset with no description placeholder in the input section, naming the placeholder', () => {
    const directory = anAssetDirectory('# Role\n\nWritten as `{{title}}`.\n\n# Input\ntitle: {{title}}\n');

    expect(() => readPromptAsset(directory)).toThrow(PromptAssetError);
    expect(() => readPromptAsset(directory)).toThrow('{{description}}');
  });

  it('derives a different version from a different base name, with no change to the application', () => {
    const first = readPromptAsset(anAssetDirectory(VALID_ASSET, 'first.txt'));
    const second = readPromptAsset(anAssetDirectory(VALID_ASSET, 'second.txt'));

    expect(first.version).toBe('first');
    expect(second.version).toBe('second');
    expect(first.version).not.toBe(second.version);
  });
});

describe('the prompt asset the repository ships', () => {
  it('loads once and derives its version from the file on disk', () => {
    const asset = loadPromptAsset();

    expect(asset.version).toBe(parse(basename(asset.location)).name);
    expect(asset.version).toMatch(/\.v\d+$/);
    expect(loadPromptAsset()).toBe(asset);
  });

  it('carries the nine sections of the asset, in order', () => {
    const asset = loadPromptAsset();
    const headings = [
      '# Role',
      '# Output',
      '# Category rules',
      '# Priority rules',
      '# When you are unsure',
      '# Confidence',
      '# Labels',
      '# Examples',
    ];
    const positions = headings.map((heading) => asset.systemPrompt.indexOf(heading));

    expect(positions.every((position) => position >= 0)).toBe(true);
    expect([...positions].sort((left, right) => left - right)).toEqual(positions);
    expect(asset.userPromptTemplate.startsWith('# Input')).toBe(true);
    expect(asset.userPromptTemplate).toContain('{{title}}');
    expect(asset.userPromptTemplate).toContain('{{description}}');
  });
});
