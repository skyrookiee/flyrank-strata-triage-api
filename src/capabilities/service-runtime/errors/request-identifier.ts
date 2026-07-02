import { randomInt } from 'node:crypto';

export const REQUEST_ID_HEADER = 'x-request-id';

export const REQUEST_ID_RESPONSE_HEADER = 'X-Request-Id';

const CALLER_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;
const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TIMESTAMP_CHARACTERS = 10;
const RANDOM_CHARACTERS = 16;

export interface RequestLike {
  readonly headers?: Record<string, string | string[] | undefined> | undefined;
  requestId?: string | undefined;
  readonly method?: string | undefined;
  readonly originalUrl?: string | undefined;
  readonly url?: string | undefined;
  readonly baseUrl?: string | undefined;
  readonly ip?: string | undefined;
  readonly route?: { path?: unknown } | undefined;
}

function encodeTimestamp(timestamp: number): string {
  let remaining = timestamp;
  let encoded = '';
  for (let index = 0; index < TIMESTAMP_CHARACTERS; index += 1) {
    encoded = CROCKFORD_ALPHABET[remaining % 32] + encoded;
    remaining = Math.floor(remaining / 32);
  }
  return encoded;
}

export function generateRequestIdentifier(now: Date = new Date()): string {
  let random = '';
  for (let index = 0; index < RANDOM_CHARACTERS; index += 1) {
    random += CROCKFORD_ALPHABET[randomInt(32)];
  }
  return `req_${encodeTimestamp(now.getTime())}${random}`;
}

function readHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  if (headers === undefined) {
    return undefined;
  }
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== name) {
      continue;
    }
    return Array.isArray(value) ? value[0] : value;
  }
  return undefined;
}

export function resolveRequestIdentifier(request: RequestLike): string {
  const attached = request.requestId;
  if (typeof attached === 'string' && attached.length > 0) {
    return attached;
  }

  const supplied = readHeader(request.headers, REQUEST_ID_HEADER);
  if (supplied !== undefined && CALLER_PATTERN.test(supplied)) {
    return supplied;
  }

  return generateRequestIdentifier();
}

export function requestPath(request: RequestLike): string {
  const raw = request.originalUrl ?? request.url ?? '';
  const separator = raw.indexOf('?');
  return separator === -1 ? raw : raw.slice(0, separator);
}
