import {
  measureText,
  toPrintable,
  truncateToWidth,
  wrapText,
} from '../../src/capabilities/task-management/reporting/report-font';

describe('the width of a text the report does not know', () => {
  it('gives a character of another alphabet the width of a letter', () => {
    expect(measureText('中', 10)).toBeGreaterThan(0);
    expect(measureText('中', 10)).toBeGreaterThan(measureText('a', 10) * 0.5);
  });

  it('gives a bold text the width of a bold letter', () => {
    expect(measureText('abcdefghij', 10, true)).toBeGreaterThan(measureText('abcdefghij', 10, false));
  });

  it('gives a mark of another alphabet the width of the letter it stands on', () => {
    expect(measureText('é', 10)).toBeCloseTo(measureText('e', 10), 5);
    expect(measureText('ü', 10)).toBeCloseTo(measureText('u', 10), 5);
  });
});

describe('a text that does not fit', () => {
  it('cuts the text and marks that it was cut', () => {
    expect(truncateToWidth('a-very-long-model-name', 30, 8)).toMatch(/\.\.\.$/);
  });

  it('cuts nothing when the width holds nothing at all', () => {
    expect(truncateToWidth('a-very-long-model-name', 2, 8)).toBe('');
  });

  it('cuts a text that is one character too long', () => {
    const width = measureText('abcd', 8);

    expect(truncateToWidth('abcde', width, 8)).toBe('ab...');
  });
});

describe('a text that is broken into lines', () => {
  it('breaks a word that is longer than a line inside itself', () => {
    const lines = wrapText('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 40, 8, false, 2);

    expect(lines).toHaveLength(2);
    expect(lines.join('').startsWith('aaaa')).toBe(true);
  });

  it('keeps the mark of a word with it', () => {
    const lines = wrapText('model-name-that-is-long', 60, 8, false, 2);

    expect(lines.join(' ')).toContain('model-name');
  });

  it('marks the last line it keeps when the text was longer', () => {
    const lines = wrapText('one two three four five six', 30, 8, false, 1);

    expect(lines).toHaveLength(1);
    expect(lines[0]?.endsWith('...')).toBe(true);
  });

  it('writes an empty text as one empty line', () => {
    expect(wrapText('', 40, 8)).toEqual(['']);
  });
});

describe('the characters the font can write', () => {
  it('writes the punctuation of a report in the way the font has it', () => {
    expect(toPrintable('a – b — c … d “quoted”')).toBe('a - b - c ... d "quoted"');
  });

  it('writes the space that is not a space as a space', () => {
    expect(toPrintable('a b')).toBe('a b');
  });

  it('writes a character of another alphabet as a question mark', () => {
    expect(toPrintable('任务')).toBe('??');
  });

  it('keeps the letters of the Latin alphabet', () => {
    expect(toPrintable('Ünïcödé')).toBe('Ünïcödé');
  });
});
