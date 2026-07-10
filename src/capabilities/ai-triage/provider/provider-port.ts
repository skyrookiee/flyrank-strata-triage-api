export interface ProviderRequest {
  kind: string;
  systemPrompt: string;
  userPrompt: string;
  model: string;
  reasoningEffort: string;
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface ProviderUsage {
  inputTokens?: number;
  outputTokens?: number;
}

export interface ProviderResult {
  text: string;
  finishReason?: string;
  requestId?: string;
  usage: ProviderUsage;
}

export type ProviderFailureClass = 'credential_rejected' | 'throttled' | 'unavailable' | 'timeout';

export interface ProviderFailure {
  class: ProviderFailureClass;
  retryable: boolean;
  retryAfterMs?: number;
}

export interface ProviderPort {
  complete(request: ProviderRequest): Promise<ProviderResult>;
}

export const PROVIDER_PORT = Symbol('PROVIDER_PORT');
