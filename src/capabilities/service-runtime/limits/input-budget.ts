import { AiRequestTooLargeError } from '../errors/service-error';

const CHARACTERS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / CHARACTERS_PER_TOKEN);
}

export function estimateRequestTokens(systemPrompt: string, userPrompt: string): number {
  return estimateTokens(systemPrompt) + estimateTokens(userPrompt);
}

export function assertWithinInputBudget(systemPrompt: string, userPrompt: string, maxInputTokens: number): void {
  const estimate = estimateRequestTokens(systemPrompt, userPrompt);

  if (estimate > maxInputTokens) {
    throw new AiRequestTooLargeError();
  }
}
