export function readPdfPages(bytes: Buffer): readonly string[] {
  const document = bytes.toString('latin1');
  const streams = [...document.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)];

  return streams.map((match) => readText(match[1] ?? ''));
}

export function pageHolding(bytes: Buffer, phrase: string): number | undefined {
  return readPdfPages(bytes).findIndex((page) => page.includes(phrase));
}

function readText(stream: string): string {
  const runs: string[] = [];
  let index = 0;

  while (index < stream.length) {
    const open = stream.indexOf('(', index);

    if (open < 0) {
      break;
    }

    let cursor = open + 1;
    let value = '';

    while (cursor < stream.length) {
      const character = stream[cursor] ?? '';

      if (character === '\\') {
        const escaped = stream[cursor + 1] ?? '';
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

    runs.push(value);
    index = cursor + 1;
  }

  return runs.join('\n');
}
