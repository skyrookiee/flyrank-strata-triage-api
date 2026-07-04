import {
  extractJsonObject,
  parseAnswer,
  stripReasoning,
  unwrapCodeFence,
} from '../../src/capabilities/ai-triage/response/answer-parser';

describe('the reasoning markup', () => {
  it('removes a think region', () => {
    expect(stripReasoning('<think>the model reasoned</think>{"category":"bug"}')).toBe('{"category":"bug"}');
  });

  it('removes a reasoning region', () => {
    expect(stripReasoning('<reasoning>the model reasoned</reasoning>{"category":"bug"}')).toBe('{"category":"bug"}');
  });

  it('removes several regions of both kinds', () => {
    const answer = '<think>one</think>{"category":"bug"}<reasoning>two</reasoning><think>three</think>';

    expect(stripReasoning(answer)).toBe('{"category":"bug"}');
  });

  it('removes a region that spans lines', () => {
    const answer = '<think>\nthe model reasoned\nover several lines\n</think>{"category":"bug"}';

    expect(stripReasoning(answer)).toBe('{"category":"bug"}');
  });

  it('keeps the text that is not inside a region', () => {
    expect(stripReasoning('before <think>hidden</think> after')).toBe('before  after');
  });
});

describe('the code fence', () => {
  it('unwraps a fenced block that is the whole answer', () => {
    expect(unwrapCodeFence('```json\n{"category":"bug"}\n```')).toBe('{"category":"bug"}');
  });

  it('unwraps a fenced block that carries no language tag', () => {
    expect(unwrapCodeFence('```\n{"category":"bug"}\n```')).toBe('{"category":"bug"}');
  });

  it('leaves a fence that is not the whole answer alone', () => {
    const answer = 'Here is the answer:\n```json\n{"category":"bug"}\n```';

    expect(unwrapCodeFence(answer)).toBe(answer);
  });
});

describe('the extracted object', () => {
  it('is found and the text around it is discarded', () => {
    const result = extractJsonObject('Here is the answer: {"category":"bug"} and that is all.');

    expect(result).toEqual({ ok: true, text: '{"category":"bug"}' });
  });

  it('does not end at a brace inside a string value', () => {
    const result = extractJsonObject('{"category":"bug","reason":"the { brace }"}');

    expect(result).toEqual({ ok: true, text: '{"category":"bug","reason":"the { brace }"}' });
  });

  it('does not end at an escaped brace inside a string value', () => {
    const result = extractJsonObject('{"category":"bug","reason":"the \\{ brace"}');

    expect(result).toEqual({ ok: true, text: '{"category":"bug","reason":"the \\{ brace"}' });
  });

  it('is reported as unterminated when the answer holds no balanced object', () => {
    const result = extractJsonObject('{"category":"bug"');

    expect(result).toEqual({
      ok: false,
      failure: { field: 'response', rule: 'must be a single JSON object', value: 'unterminated' },
    });
  });

  it('is reported as unterminated when the answer holds no brace at all', () => {
    const result = extractJsonObject('there is no object here');

    expect(result).toEqual({
      ok: false,
      failure: { field: 'response', rule: 'must be a single JSON object', value: 'unterminated' },
    });
  });
});

describe('the parsed answer', () => {
  it('is the object out of a fenced answer', () => {
    const result = parseAnswer('```json\n{"category":"bug"}\n```');

    expect(result).toEqual({ ok: true, value: { category: 'bug' } });
  });

  it('is the object out of an answer that carries reasoning', () => {
    const result = parseAnswer('<think>reasoning</think>{"category":"bug"}');

    expect(result).toEqual({ ok: true, value: { category: 'bug' } });
  });

  it('is reported as unparseable when the extracted text is not JSON', () => {
    const result = parseAnswer('{"category": bug}');

    expect(result).toEqual({
      ok: false,
      failures: [{ field: 'response', rule: 'must be a single JSON object', value: 'unparseable' }],
    });
  });

  it('is reported as unterminated when the answer holds no balanced object', () => {
    const result = parseAnswer('{"category":"bug"');

    expect(result).toEqual({
      ok: false,
      failures: [{ field: 'response', rule: 'must be a single JSON object', value: 'unterminated' }],
    });
  });

  it('reports an answer that is not text rather than raising', () => {
    const result = parseAnswer(42);

    expect(result).toEqual({
      ok: false,
      failures: [{ field: 'response', rule: 'must be a single JSON object', value: 'number' }],
    });
  });
});
