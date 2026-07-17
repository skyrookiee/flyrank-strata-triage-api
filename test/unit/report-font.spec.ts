import {
  measureText,
  toPrintable,
  truncateToWidth,
  wrapText,
} from '../../src/capabilities/task-management/reporting/report-font';

describe('the width of the text', () => {
  it('measures a text wider when it is bigger', () => {
    const small = measureText('Strata', 8);
    const large = measureText('Strata', 16);

    expect(large).toBeCloseTo(small * 2, 5);
  });

  it('measures a text wider when it is bold', () => {
    expect(measureText('Strata', 9, true)).toBeGreaterThan(measureText('Strata', 9, false));
  });

  it('measures a letter with an accent as the letter it is', () => {
    expect(measureText('é', 10)).toBeCloseTo(measureText('e', 10), 5);
  });

  it('measures an empty text as nothing', () => {
    expect(measureText('', 10)).toBe(0);
  });

  it('cuts a text that does not fit and marks that it was cut', () => {
    const cut = truncateToWidth('a-very-long-model-name', 40, 8);

    expect(cut.endsWith('...')).toBe(true);
    expect(measureText(cut, 8)).toBeLessThanOrEqual(40);
  });

  it('keeps a text that fits as it is', () => {
    expect(truncateToWidth('Strata', 200, 8)).toBe('Strata');
  });

  it('breaks a text on the spaces it holds', () => {
    const lines = wrapText('one two three four five six seven eight nine ten', 60, 8, false, 5);

    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join(' ')).toBe('one two three four five six seven eight nine ten');
  });

  it('breaks a name after the marks that join its parts', () => {
    const lines = wrapText('a-very-long-model-name-that-does-not-fit', 91, 8, false, 2);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('a-very-long-model-name-');
    expect(lines[1]).toBe('that-does-not-fit');
  });

  it('marks the last line it keeps when the text was longer', () => {
    const lines = wrapText('one two three four five six seven eight nine ten', 40, 8, false, 2);

    expect(lines).toHaveLength(2);
    expect(lines[1]?.endsWith('...')).toBe(true);
  });

  it('writes the characters the font can write', () => {
    expect(toPrintable('a ‘quoted’ word — a dash')).toBe("a 'quoted' word - a dash");
    expect(toPrintable('an ellipsis…')).toBe('an ellipsis...');
    expect(toPrintable('a € sign')).toBe('a EUR sign');
  });

  it('writes a character the font cannot write as a question mark', () => {
    expect(toPrintable('a 任务')).toBe('a ??');
  });

  it('keeps the letters of the Latin alphabet', () => {
    expect(toPrintable('München')).toBe('München');
  });
});
