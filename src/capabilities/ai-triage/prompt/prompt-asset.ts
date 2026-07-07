import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, parse, resolve } from 'node:path';

const ASSET_DIRECTORY = 'prompts';

const DECISION_ASSET_DIRECTORY = 'decision';

const INPUT_SECTION_HEADING = '# Input';

const TITLE_PLACEHOLDER = '{{title}}';
const DESCRIPTION_PLACEHOLDER = '{{description}}';
const QUESTION_PLACEHOLDER = '{{question}}';

export interface AssetPlaceholders {
  readonly system: readonly string[];
  readonly input: readonly string[];
}

export const CLASSIFICATION_PLACEHOLDERS: AssetPlaceholders = {
  system: [TITLE_PLACEHOLDER],
  input: [TITLE_PLACEHOLDER, DESCRIPTION_PLACEHOLDER],
};

export const DECISION_PLACEHOLDERS: AssetPlaceholders = {
  system: [],
  input: [QUESTION_PLACEHOLDER, TITLE_PLACEHOLDER, DESCRIPTION_PLACEHOLDER],
};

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

export function readPromptAsset(
  directory: string,
  placeholders: AssetPlaceholders = CLASSIFICATION_PLACEHOLDERS,
): PromptAsset {
  const location = locateAsset(resolve(directory));
  const content = readAsset(location);
  const offset = inputSectionOffset(content);

  if (offset === -1) {
    throw new PromptAssetError(`the prompt asset at "${location}" has no "${INPUT_SECTION_HEADING}" section`);
  }

  const systemPrompt = content.slice(0, offset);
  const userPromptTemplate = content.slice(offset);

  for (const placeholder of placeholders.system) {
    if (!systemPrompt.includes(placeholder)) {
      throw new PromptAssetError(
        `the prompt asset at "${location}" does not contain the placeholder "${placeholder}" before the input section`,
      );
    }
  }

  for (const placeholder of placeholders.input) {
    if (!userPromptTemplate.includes(placeholder)) {
      throw new PromptAssetError(
        `the prompt asset at "${location}" does not contain the placeholder "${placeholder}" in the input section`,
      );
    }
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

export const DECISION_PROMPT_ASSET = Symbol('DECISION_PROMPT_ASSET');

let decisionLoaded: PromptAsset | undefined;

export function loadDecisionPromptAsset(): PromptAsset {
  if (decisionLoaded === undefined) {
    decisionLoaded = readPromptAsset(join(assetDirectory(), DECISION_ASSET_DIRECTORY), DECISION_PLACEHOLDERS);
  }

  return decisionLoaded;
}
