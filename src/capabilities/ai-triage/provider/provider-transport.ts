export interface ProviderTransportRequest {
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Readonly<Record<string, unknown>>;
  readonly timeoutMs: number;
}

export interface ProviderTransportResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}

export type ProviderTransport = (request: ProviderTransportRequest) => Promise<ProviderTransportResponse>;

export class ProviderRequestTimeoutError extends Error {
  constructor() {
    super('the provider request did not answer inside its ceiling');
    this.name = 'ProviderRequestTimeoutError';
  }
}

function isTimeout(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'TimeoutError';
}

export const defaultProviderTransport: ProviderTransport = async (request) => {
  let response: Response;

  try {
    response = await fetch(request.url, {
      method: 'POST',
      headers: { ...request.headers },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(request.timeoutMs),
    });
  } catch (error) {
    if (isTimeout(error)) {
      throw new ProviderRequestTimeoutError();
    }

    throw error;
  }

  return {
    status: response.status,
    headers: Object.fromEntries(response.headers.entries()),
    body: await response.text(),
  };
};
