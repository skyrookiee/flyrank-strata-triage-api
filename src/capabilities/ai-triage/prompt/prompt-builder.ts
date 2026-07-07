import type { PromptAsset } from './prompt-asset';

const TITLE_PLACEHOLDER = '{{title}}';
const DESCRIPTION_PLACEHOLDER = '{{description}}';

export interface PromptTask {
  readonly title: string;
  readonly description: string;
}

export interface RenderedPrompt {
  readonly systemPrompt: string;
  readonly userPrompt: string;
}

export class PromptRenderError extends Error {
  constructor(
    message: string,
    readonly renderedPrompt: string,
  ) {
    super(message);
    this.name = 'PromptRenderError';
  }
}

function substitute(text: string, placeholder: string, value: string): string {
  return text.split(placeholder).join(value);
}

export function renderPrompt(asset: PromptAsset, task: PromptTask): RenderedPrompt {
  return renderAsset(asset, {
    [TITLE_PLACEHOLDER]: task.title,
    [DESCRIPTION_PLACEHOLDER]: task.description,
  });
}

export function renderAsset(asset: PromptAsset, values: Readonly<Record<string, string>>): RenderedPrompt {
  let userPrompt = asset.userPromptTemplate;

  for (const [placeholder, value] of Object.entries(values)) {
    userPrompt = substitute(userPrompt, placeholder, value);
  }

  if (userPrompt.includes('{') || userPrompt.includes('}')) {
    throw new PromptRenderError(
      'the rendered user prompt still contains a brace; the asset and the renderer have drifted apart',
      userPrompt,
    );
  }

  return {
    systemPrompt: asset.systemPrompt,
    userPrompt,
  };
}
