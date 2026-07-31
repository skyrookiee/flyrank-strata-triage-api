import type { PromptAsset } from './prompt-asset';
import { DESCRIPTION_PLACEHOLDER, TITLE_PLACEHOLDER } from './placeholders';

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

const PLACEHOLDER = /\{\{([a-z]+)\}\}/g;

   
                                                                
  
                                                                             
                                                                              
                                                                        
                                                                             
                                                          
   
function substitute(text: string, values: Readonly<Record<string, string>>): string {
  const missing = new Set<string>();

  const rendered = text.replace(PLACEHOLDER, (match, name: string) => {
    const key = `{{${name}}}`;
    const value = values[key];

    if (value === undefined) {
      missing.add(key);
      return match;
    }

    return JSON.stringify(value);
  });

  if (missing.size > 0) {
    throw new PromptRenderError(
      `the prompt asks for ${[...missing].join(', ')} and the caller gave no value`,
      rendered,
    );
  }

  return rendered;
}

export function renderPrompt(asset: PromptAsset, task: PromptTask): RenderedPrompt {
  return renderAsset(asset, {
    [TITLE_PLACEHOLDER]: task.title,
    [DESCRIPTION_PLACEHOLDER]: task.description,
  });
}

export function renderAsset(asset: PromptAsset, values: Readonly<Record<string, string>>): RenderedPrompt {
  return {
    systemPrompt: asset.systemPrompt,
    userPrompt: substitute(asset.userPromptTemplate, values),
  };
}
