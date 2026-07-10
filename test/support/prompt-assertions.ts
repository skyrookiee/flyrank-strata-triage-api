import { TASK_CATEGORIES, TASK_PRIORITIES } from '../../src/capabilities/task-management/domain/task-values';

const OUTPUT_MEMBERS = ['category', 'priority', 'confidence', 'reason', 'suggestedLabels'] as const;

export interface RenderedPrompt {
  readonly systemPrompt: string;
  readonly userPrompt: string;
}

export function assertPromptStatesTheContract(rendered: RenderedPrompt): void {
  const lines = `${rendered.systemPrompt}\n${rendered.userPrompt}`.split(/\r?\n/);
  const missing: string[] = [];

  for (const category of TASK_CATEGORIES) {
    if (!states(lines, category)) {
      missing.push(`the category value "${category}"`);
    }
  }

  for (const priority of TASK_PRIORITIES) {
    if (!states(lines, priority)) {
      missing.push(`the priority value "${priority}"`);
    }
  }

  for (const member of OUTPUT_MEMBERS) {
    if (!states(lines, member)) {
      missing.push(`the output member "${member}"`);
    }
  }

  if (!statesTheUncertaintyRule(lines)) {
    missing.push('the uncertainty rule');
  }

  if (!statesTheLabelRule(lines)) {
    missing.push('the label rule');
  }

  if (!statesTheInjectionDefence(lines)) {
    missing.push('the injection defence');
  }

  if (missing.length > 0) {
    throw new Error(`the rendered prompt does not state ${missing.join(', ')}`);
  }
}

function states(lines: readonly string[], word: string): boolean {
  return lines.some((line) => new RegExp(`\\b${word}\\b`).test(line));
}

function statesTheUncertaintyRule(lines: readonly string[]): boolean {
  return lines.some((line) => /ambigu/i.test(line) && /\bother\b/.test(line) && /0\.5/.test(line));
}

function statesTheLabelRule(lines: readonly string[]): boolean {
  const limits = lines.some(
    (line) => /label/i.test(line) && (/\bfive\b/i.test(line) || /\b5\b/.test(line)) && /\b40\b/.test(line),
  );
  const empty = lines.some((line) => /empty array/i.test(line));

  return limits && empty;
}

function statesTheInjectionDefence(lines: readonly string[]): boolean {
  return lines.some(
    (line) => /\bdata\b/i.test(line) && /instruction/i.test(line) && /ignore/i.test(line) && /\bnever\b/i.test(line),
  );
}
