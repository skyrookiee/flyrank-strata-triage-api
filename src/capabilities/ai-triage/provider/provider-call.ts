import type { AiSettings } from '../../service-runtime/configuration/ai-settings';
import { ProviderFailureError } from './provider-failure.error';
import type { ProviderFailure, ProviderRequest } from './provider-port';
import type { TokenTotal } from './token-total';

export interface ProviderMetrics {
  readonly model: string;
  readonly promptVersion: string;
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly durationMs: number;
  readonly providerRequestId?: string;
}

export function providerRequest(
  kind: string,
  systemPrompt: string,
  userPrompt: string,
  settings: AiSettings,
  timeoutMs: number,
): ProviderRequest {
  return {
    kind,
    systemPrompt,
    userPrompt,
    model: settings.model ?? '',
    reasoningEffort: settings.reasoningEffort ?? '',
    maxOutputTokens: settings.maxOutputTokens,
    timeoutMs,
  };
}

export function providerFailureOf(error: unknown): ProviderFailure {
  if (error instanceof ProviderFailureError) {
    return error.failure;
  }

  throw error;
}

export function requestCeiling(attemptTimeoutMs: number, deadline: number, now: number): number {
  return Math.min(attemptTimeoutMs, deadline - now);
}

export function measuredCall(
  model: string,
  promptVersion: string,
  usage: TokenTotal,
  durationMs: number,
  providerRequestId: string | undefined,
): ProviderMetrics {
  return {
    model,
    promptVersion,
    ...(usage.inputTokens === undefined ? {} : { inputTokens: usage.inputTokens }),
    ...(usage.outputTokens === undefined ? {} : { outputTokens: usage.outputTokens }),
    durationMs,
    ...(providerRequestId === undefined ? {} : { providerRequestId }),
  };
}
