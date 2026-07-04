import { describeType } from './answer-failure';
import type { Failure } from './answer-failure';

const THINK_REGION = /<think>[\s\S]*?<\/think>/g;
const REASONING_REGION = /<reasoning>[\s\S]*?<\/reasoning>/g;

const FENCED_BLOCK = /^```[^\n]*\r?\n([\s\S]*?)\r?\n?```$/;

const OBJECT_RULE = 'must be a single JSON object';

export type ParseOutcome =
  { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly failures: readonly Failure[] };

export type Extraction =
  { readonly ok: true; readonly text: string } | { readonly ok: false; readonly failure: Failure };

export function stripReasoning(text: string): string {
  return text.replace(THINK_REGION, '').replace(REASONING_REGION, '');
}

export function unwrapCodeFence(text: string): string {
  const match = FENCED_BLOCK.exec(text.trim());

  return match === null ? text : match[1]!.trim();
}

   
                                             
  
                                                                        
                                                                            
                                                                   
   
export function extractJsonObject(text: string): Extraction {
  const start = text.indexOf('{');
  if (start === -1) {
    return { ok: false, failure: unterminated() };
  }

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const character = text[index]!;

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === '"') {
        inString = false;
      }
      continue;
    }

    if (character === '"') {
      inString = true;
      continue;
    }
    if (character === '{') {
      depth += 1;
      continue;
    }
    if (character === '}') {
      depth -= 1;
      if (depth === 0) {
        return { ok: true, text: text.slice(start, index + 1) };
      }
    }
  }

  return { ok: false, failure: unterminated() };
}

export function parseJson(
  text: string,
): { readonly ok: true; readonly value: unknown } | { readonly ok: false; readonly failure: Failure } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, failure: { field: 'response', rule: OBJECT_RULE, value: 'unparseable' } };
  }
}

export function parseAnswer(answer: unknown): ParseOutcome {
  if (typeof answer !== 'string') {
    return {
      ok: false,
      failures: [{ field: 'response', rule: OBJECT_RULE, value: describeType(answer) }],
    };
  }

  const extraction = extractJsonObject(unwrapCodeFence(stripReasoning(answer)));
  if (!extraction.ok) {
    return { ok: false, failures: [extraction.failure] };
  }

  const parsed = parseJson(extraction.text);
  if (!parsed.ok) {
    return { ok: false, failures: [parsed.failure] };
  }

  return { ok: true, value: parsed.value };
}

function unterminated(): Failure {
  return { field: 'response', rule: OBJECT_RULE, value: 'unterminated' };
}
