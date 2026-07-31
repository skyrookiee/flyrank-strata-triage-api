import { ProviderFailureError } from './provider-failure.error';
import { requestCeiling } from './provider-call';
import type { ProviderFailure, ProviderPort, ProviderRequest, ProviderResult, ProviderUsage } from './provider-port';
import { defaultProviderTransport, ProviderRequestTimeoutError } from './provider-transport';
import type { ProviderTransport, ProviderTransportResponse } from './provider-transport';
import type { AiSettings } from '../../service-runtime/configuration/ai-settings';

const BASE_DELAY_MS = 250;
const MAX_DELAY_MS = 4000;
const CHAT_COMPLETIONS_PATH = '/chat/completions';

export function retryDelayBaseMs(attemptIndex: number): number {
  return Math.min(BASE_DELAY_MS * 2 ** attemptIndex, MAX_DELAY_MS);
}

export function computeRetryDelayMs(attemptIndex: number, providerWaitMs?: number): number {
  const jittered = retryDelayBaseMs(attemptIndex) * (0.5 + Math.random() * 0.5);

  return providerWaitMs === undefined ? jittered : Math.max(jittered, providerWaitMs);
}

function timeoutFailure(): ProviderFailure {
  return { class: 'timeout', retryable: true };
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function readUsage(usage: Record<string, unknown> | undefined): ProviderUsage {
  if (usage === undefined) {
    return {};
  }

  const inputTokens = usage['prompt_tokens'];
  const outputTokens = usage['completion_tokens'];

  return {
    ...(typeof inputTokens === 'number' ? { inputTokens } : {}),
    ...(typeof outputTokens === 'number' ? { outputTokens } : {}),
  };
}

function readIdentifier(header: string | undefined, body: unknown): string | undefined {
  if (header !== undefined && header.length > 0) {
    return header;
  }

  return typeof body === 'string' && body.length > 0 ? body : undefined;
}

function readAnswer(body: string, headers: Readonly<Record<string, string>>): ProviderResult | undefined {
  let parsed: Record<string, unknown> | undefined;

  try {
    parsed = asRecord(JSON.parse(body));
  } catch {
    return undefined;
  }

  if (parsed === undefined) {
    return undefined;
  }

  const choices = Array.isArray(parsed['choices']) ? parsed['choices'] : undefined;
  const choice = asRecord(choices?.[0]);
  const message = asRecord(choice?.['message']);
  const content = message?.['content'];
  const text = contentText(content);

  if (text === undefined) {
    return undefined;
  }

  const finishReason = choice?.['finish_reason'];
  const requestId = readIdentifier(headerValue(headers, 'x-request-id'), parsed['id']);

  return {
    text,
    ...(typeof finishReason === 'string' && finishReason.length > 0 ? { finishReason } : {}),
    ...(requestId === undefined ? {} : { requestId }),
    usage: readUsage(asRecord(parsed['usage'])),
  };
}

interface ContentPart {
  readonly type?: unknown;
  readonly text?: unknown;
}

   
                                  
  
                                                                          
                                                                           
                                                                  
   
function contentText(content: unknown): string | undefined {
  if (typeof content === 'string') {
    return content;
  }

  if (!Array.isArray(content)) {
    return undefined;
  }

  const parts = content.map((part) => {
    if (typeof part !== 'object' || part === null) {
      return '';
    }

    const candidate = part as ContentPart;

    return candidate.type === 'text' && typeof candidate.text === 'string' ? candidate.text : '';
  });

  return parts.join('');
}

function headerValue(headers: Readonly<Record<string, string>>, name: string): string | undefined {
  const wanted = name.toLowerCase();

  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === wanted) {
      return value;
    }
  }

  return undefined;
}

function parseRetryAfterMs(value: string | undefined): number | undefined {
  if (value === undefined || value.trim() === '') {
    return undefined;
  }

  const seconds = Number(value);

  if (Number.isFinite(seconds)) {
    return Math.max(0, Math.round(seconds * 1000));
  }

  const date = Date.parse(value);

  if (Number.isNaN(date)) {
    return undefined;
  }

  return Math.max(0, date - Date.now());
}

export class ProviderAdapter implements ProviderPort {
  private readonly apiKey: string | undefined;

  constructor(
    private readonly settings: AiSettings,
    private readonly transport: ProviderTransport = defaultProviderTransport,
  ) {
    this.apiKey = settings.apiKey;
  }

  async complete(request: ProviderRequest): Promise<ProviderResult> {
    const deadline = Date.now() + this.settings.totalTimeoutMs;
    const maximumAttempts = this.settings.maxRetries + 1;
    let failure: ProviderFailure = { class: 'unavailable', retryable: true };

    for (let attempt = 0; attempt < maximumAttempts; attempt += 1) {
      const ceiling = this.ceilingFor(request, deadline);

      if (ceiling <= 0) {
        throw new ProviderFailureError(timeoutFailure());
      }

      try {
        return await this.attempt(request, ceiling);
      } catch (error) {
        failure = this.failureOf(error);
      }

      if (!failure.retryable) {
        throw new ProviderFailureError(failure);
      }

      if (attempt === maximumAttempts - 1) {
        break;
      }

      const delay = computeRetryDelayMs(attempt, failure.retryAfterMs);

      if (Date.now() + delay >= deadline) {
        throw new ProviderFailureError(timeoutFailure());
      }

      await sleep(delay);
    }

    if (Date.now() >= deadline) {
      throw new ProviderFailureError(timeoutFailure());
    }

    throw new ProviderFailureError(failure);
  }

  private ceilingFor(request: ProviderRequest, deadline: number): number {
    return Math.min(request.timeoutMs, requestCeiling(this.settings.attemptTimeoutMs, deadline, Date.now()));
  }

  private async attempt(request: ProviderRequest, ceiling: number): Promise<ProviderResult> {
    const baseUrl = this.settings.baseUrl;

    if (baseUrl === undefined) {
      throw new ProviderFailureError({ class: 'unavailable', retryable: false });
    }

    const response = await this.transport({
      url: `${baseUrl.replace(/\/+$/, '')}${CHAT_COMPLETIONS_PATH}`,
      headers: {
        'content-type': 'application/json',
        ...(this.apiKey === undefined ? {} : { authorization: `Bearer ${this.apiKey}` }),
      },
      body: this.buildBody(request),
      timeoutMs: ceiling,
    });

    return this.interpret(response);
  }

  private buildBody(request: ProviderRequest): Record<string, unknown> {
    const body: Record<string, unknown> = {
      model: request.model,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: request.userPrompt },
      ],
      max_tokens: request.maxOutputTokens,
      ...(this.settings.temperature === undefined ? {} : { temperature: this.settings.temperature }),
    };

    if (request.reasoningEffort.trim() !== '') {
      body['reasoning_effort'] = request.reasoningEffort;
    }

    return body;
  }

  private interpret(response: ProviderTransportResponse): ProviderResult {
    if (response.status !== 200) {
      throw new ProviderFailureError(this.failureForStatus(response));
    }

    const answer = readAnswer(response.body, response.headers);

    if (answer === undefined) {
      throw new ProviderFailureError({ class: 'unavailable', retryable: false });
    }

    return answer;
  }

  private failureForStatus(response: ProviderTransportResponse): ProviderFailure {
    const status = response.status;

    if (status === 401 || status === 403) {
      return { class: 'credential_rejected', retryable: false };
    }

    if (status === 429) {
      const retryAfterMs = parseRetryAfterMs(headerValue(response.headers, 'retry-after'));

      return {
        class: 'throttled',
        retryable: true,
        ...(retryAfterMs === undefined ? {} : { retryAfterMs }),
      };
    }

    if (status >= 500) {
      return { class: 'unavailable', retryable: true };
    }

    return { class: 'unavailable', retryable: false };
  }

  private failureOf(error: unknown): ProviderFailure {
    if (error instanceof ProviderFailureError) {
      return error.failure;
    }

    if (error instanceof ProviderRequestTimeoutError) {
      return timeoutFailure();
    }

    return { class: 'unavailable', retryable: true };
  }
}
