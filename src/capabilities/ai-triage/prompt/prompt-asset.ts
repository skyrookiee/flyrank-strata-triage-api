import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, parse, resolve } from 'node:path';

const ASSET_DIRECTORY = 'prompts';

const INPUT_SECTION_HEADING = '# Input';

const TITLE_PLACEHOLDER = '{{title}}';
const DESCRIPTION_PLACEHOLDER = '{{description}}';

export interface PromptAsset {
  readonly version: string;
  readonly systemPrompt: string;
  readonly userPromptTemplate: string;
  readonly location: string;
}

export const PROMPT_ASSET = Symbol('PROMPT_ASSET');

export class PromptAssetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PromptAssetError';
  }
}

function repositoryRoot(): string {
  let current = __dirname;

  for (;;) {
    if (existsSync(join(current, 'package.json'))) {
      return current;
    }

    const parent = dirname(current);
    if (parent === current) {
      throw new PromptAssetError(`no package manifest was found above "${__dirname}"`);
    }
    current = parent;
  }
}

function assetDirectory(): string {
  return join(repositoryRoot(), ASSET_DIRECTORY);
}

function locateAsset(directory: string): string {
  if (!existsSync(directory)) {
    throw new PromptAssetError(`the prompt asset directory "${directory}" does not exist`);
  }

  const assets = readdirSync(directory, { withFileTypes: true }).filter(
    (entry) => !entry.name.startsWith('.') && entry.isFile(),
  );

  if (assets.length === 0) {
    throw new PromptAssetError(`the prompt asset directory "${directory}" holds no asset`);
  }

  if (assets.length > 1) {
    throw new PromptAssetError(
      `the prompt asset directory "${directory}" holds ${assets.length} assets; exactly one is expected`,
    );
  }

  return join(directory, assets[0]!.name);
}

function readAsset(location: string): string {
  try {
    return readFileSync(location, 'utf8');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    throw new PromptAssetError(`the prompt asset at "${location}" cannot be read: ${reason}`);
  }
}

function inputSectionOffset(content: string): number {
  let offset = 0;

  for (const line of content.split('\n')) {
    if (line.trim() === INPUT_SECTION_HEADING) {
      return offset;
    }
    offset += line.length + 1;
  }

  return -1;
}

export function readPromptAsset(directory: string): PromptAsset {
  const location = locateAsset(resolve(directory));
  const content = readAsset(location);
  const offset = inputSectionOffset(content);

  if (offset === -1) {
    throw new PromptAssetError(`the prompt asset at "${location}" has no "${INPUT_SECTION_HEADING}" section`);
  }

  const systemPrompt = content.slice(0, offset);
  const userPromptTemplate = content.slice(offset);

  if (!systemPrompt.includes(TITLE_PLACEHOLDER)) {
    throw new PromptAssetError(
      `the prompt asset at "${location}" does not contain the title placeholder "${TITLE_PLACEHOLDER}" before the input section`,
    );
  }

  if (!userPromptTemplate.includes(TITLE_PLACEHOLDER)) {
    throw new PromptAssetError(
      `the prompt asset at "${location}" does not contain the title placeholder "${TITLE_PLACEHOLDER}" in the input section`,
    );
  }

  if (!userPromptTemplate.includes(DESCRIPTION_PLACEHOLDER)) {
    throw new PromptAssetError(
      `the prompt asset at "${location}" does not contain the description placeholder "${DESCRIPTION_PLACEHOLDER}" in the input section`,
    );
  }

  return {
    version: parse(location).name,
    systemPrompt,
    userPromptTemplate,
    location,
  };
}

let loaded: PromptAsset | undefined;

export function loadPromptAsset(): PromptAsset {
  if (loaded === undefined) {
    loaded = readPromptAsset(assetDirectory());
  }

  return loaded;
}
