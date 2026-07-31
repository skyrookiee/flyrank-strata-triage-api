import type { ServiceConfiguration } from './configuration';
import type { ParsedEnvironment } from './configuration.schema';

export type ReasoningEffort = ParsedEnvironment['OPENAI_REASONING_EFFORT'];

export type ProviderMode = ParsedEnvironment['AI_PROVIDER'];

export const AI_SETTINGS = Symbol('AI_SETTINGS');

export interface AiSettings {
  readonly enabled: boolean;
  readonly mode: ProviderMode;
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
  readonly temperature?: number;
  readonly maxCallsPerRequest?: number;
  readonly quarantinePath?: string;
  readonly quarantineMode?: 'hash' | 'full';
  readonly stubModelName?: string;
}

export function toAiSettings(configuration: ServiceConfiguration): AiSettings {
  return Object.freeze({
    enabled: configuration.aiCapability.enabled,
    mode: configuration.aiProvider.mode,
    baseUrl: configuration.aiProvider.baseUrl,
    apiKey: configuration.aiProvider.apiKey,
    model:
      configuration.aiProvider.mode === 'stub'
        ? configuration.aiCapability.stubModelName
        : configuration.aiProvider.model,
    reasoningEffort: configuration.aiProvider.reasoningEffort,
    attemptTimeoutMs: configuration.aiCapability.attemptTimeoutMs,
    totalTimeoutMs: configuration.aiCapability.totalTimeoutMs,
    maxOutputTokens: configuration.aiCapability.maxOutputTokens,
    maxInputTokens: configuration.aiCapability.maxInputTokens,
    maxRetries: configuration.aiCapability.maxRetries,
    maxConcurrency: configuration.aiCapability.maxConcurrency,
    rateLimitPerMinute: configuration.aiCapability.rateLimitPerMinute,
    ...(configuration.aiCapability.temperature === undefined
      ? {}
      : { temperature: configuration.aiCapability.temperature }),
    ...(configuration.aiCapability.maxCallsPerRequest === undefined
      ? {}
      : { maxCallsPerRequest: configuration.aiCapability.maxCallsPerRequest }),
    ...(configuration.aiCapability.quarantinePath === undefined
      ? {}
      : { quarantinePath: configuration.aiCapability.quarantinePath }),
    ...(configuration.aiCapability.quarantineMode === undefined
      ? {}
      : { quarantineMode: configuration.aiCapability.quarantineMode }),
    ...(configuration.aiCapability.stubModelName === undefined
      ? {}
      : { stubModelName: configuration.aiCapability.stubModelName }),
  });
}
