import type { ServiceConfiguration } from './configuration';
import type { ParsedEnvironment } from './configuration.schema';

export type ReasoningEffort = ParsedEnvironment['OPENAI_REASONING_EFFORT'];

export const AI_SETTINGS = Symbol('AI_SETTINGS');

export interface AiSettings {
  readonly enabled: boolean;
  readonly baseUrl: string | undefined;
  readonly apiKey: string | undefined;
  readonly model: string | undefined;
  readonly reasoningEffort: ReasoningEffort | undefined;
  readonly attemptTimeoutMs: number;
  readonly totalTimeoutMs: number;
  readonly maxOutputTokens: number;
  readonly maxInputTokens: number;
  readonly maxRetries: number;
  readonly maxConcurrency: number;
  readonly rateLimitPerMinute: number;
}

export function toAiSettings(configuration: ServiceConfiguration): AiSettings {
  return Object.freeze({
    enabled: configuration.aiCapability.enabled,
    baseUrl: configuration.aiProvider.baseUrl,
    apiKey: configuration.aiProvider.apiKey,
    model: configuration.aiProvider.model,
    reasoningEffort: configuration.aiProvider.reasoningEffort,
    attemptTimeoutMs: configuration.aiCapability.attemptTimeoutMs,
    totalTimeoutMs: configuration.aiCapability.totalTimeoutMs,
    maxOutputTokens: configuration.aiCapability.maxOutputTokens,
    maxInputTokens: configuration.aiCapability.maxInputTokens,
    maxRetries: configuration.aiCapability.maxRetries,
    maxConcurrency: configuration.aiCapability.maxConcurrency,
    rateLimitPerMinute: configuration.aiCapability.rateLimitPerMinute,
  });
}
