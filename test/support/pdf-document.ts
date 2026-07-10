import { inflateSync } from 'node:zlib';

export function readPdfPages(bytes: Buffer): readonly string[] {
  const document = bytes.toString('latin1');
  const streams = [...document.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];

  return streams.map((match) => readText(match[1] ?? ''));
}

export interface PdfTextRun {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

export function readPdfTextPositions(bytes: Buffer): readonly (readonly PdfTextRun[])[] {
  const document = bytes.toString('latin1');
  const streams = [...document.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];

  return streams.map((match) => {
    const stream = match[1] ?? '';
    const matrices = [...content(stream).matchAll(/1 0 0 1 ([\d.]+) ([\d.]+) Tm/g)].map((matrix) => ({
      x: Number(matrix[1]),
      y: Number(matrix[2]),
    }));

    return runsOf(stream).map((text, index) => {
      const matrix = matrices[index];

      return { text, x: matrix?.x ?? 0, y: matrix?.y ?? 0 };
    });
  });
}

export function pageHolding(bytes: Buffer, phrase: string): number | undefined {
  return readPdfPages(bytes).findIndex((page) => page.includes(phrase));
}

function readText(stream: string): string {
  return runsOf(stream).join('\n');
}

function runsOf(stream: string): string[] {
  const text = content(stream);
  const runs: string[] = [];
  let run = '';
  let depth = 0;
  let index = 0;

  while (index < text.length) {
    const next = nearest(text, index, ['[', ']', '(', '<']);

    if (next < 0) {
      break;
    }

    const character = text[next];

    if (character === '[') {
      depth += 1;
      index = next + 1;

      continue;
    }

    if (character === ']') {
      depth -= 1;

      if (depth === 0 && run.length > 0) {
        runs.push(run);
        run = '';
      }

      index = next + 1;

      continue;
    }

    const read = character === '(' ? readLiteral(text, next) : readHexadecimal(text, next);

    if (depth === 0) {
      if (run.length > 0) {
        runs.push(run);
      }

      run = read.value;
    } else {
      run += read.value;
    }

    index = read.next;
  }

  if (run.length > 0) {
    runs.push(run);
  }

  return runs;
}

function nearest(text: string, index: number, characters: readonly string[]): number {
  let found = -1;

  for (const character of characters) {
    const at = text.indexOf(character, index);

    if (at >= 0 && (found < 0 || at < found)) {
      found = at;
    }
  }

  return found;
}

function content(stream: string): string {
  try {
    return inflateSync(Buffer.from(stream, 'latin1')).toString('latin1');
  } catch {
    return stream;
  }
}

function readLiteral(text: string, open: number): { value: string; next: number } {
  let cursor = open + 1;
  let value = '';

  while (cursor < text.length) {
    const character = text[cursor] ?? '';

    if (character === '\\') {
      const escaped = text[cursor + 1] ?? '';
      value += escaped === '(' ? '(' : escaped === ')' ? ')' : escaped === '\\' ? '\\' : escaped;
      cursor += 2;
      continue;
    }

    if (character === ')') {
      break;
    }

    value += character;
    cursor += 1;
  }

  return { value, next: cursor + 1 };
}

function readHexadecimal(text: string, open: number): { value: string; next: number } {
  const close = text.indexOf('>', open);
  const digits = text.slice(open + 1, close < 0 ? text.length : close);
  const bytes: number[] = [];

  for (let index = 0; index + 1 < digits.length; index += 2) {
    bytes.push(Number.parseInt(digits.slice(index, index + 2), 16));
  }

  return { value: Buffer.from(bytes).toString('latin1'), next: (close < 0 ? text.length : close) + 1 };
}
