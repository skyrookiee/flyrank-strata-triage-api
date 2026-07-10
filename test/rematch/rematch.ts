export interface Answer {
  readonly name: string;
  readonly status: number;
  readonly code: string | null;
  readonly members: readonly string[];
}

export interface Comparison {
  readonly generated: readonly Answer[];
  readonly handBuilt: readonly Answer[];
  readonly differences: readonly string[];
}

export interface SubjectResult {
  readonly subject: string;
  readonly differences: readonly string[];
  readonly notes: readonly string[];
}

export function extractTheFile(answer: string): string {
  const fenced = /^```[a-z]*\r?\n([\s\S]*?)^```/m.exec(answer);

  if (fenced === null) {
    throw new Error('the answer held no code block');
  }

  return fenced[1] ?? '';
}

export function membersOf(body: unknown): string[] {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return [];
  }

  return Object.keys(body).sort();
}

export function compare(
  generated: readonly Answer[],
  handBuilt: readonly Answer[],
  nameOfTheGeneratedSide = 'the generated service',
): string[] {
  const differences: string[] = [];

  generated.forEach((answer, index) => {
    const other = handBuilt[index];

    if (other === undefined) {
      differences.push(`${answer.name}: ${nameOfTheGeneratedSide} answered and the hand-built one did not`);
      return;
    }

    if (answer.status !== other.status) {
      differences.push(
        `${answer.name}: ${nameOfTheGeneratedSide} answered ${answer.status}, the hand-built one ${other.status}`,
      );
    }

    if (answer.code !== other.code) {
      differences.push(
        `${answer.name}: ${nameOfTheGeneratedSide} answered with the code ${answer.code ?? 'none'}, the hand-built one with ${other.code ?? 'none'}`,
      );
    }

    const missing = other.members.filter((member) => !answer.members.includes(member));
    const extra = answer.members.filter((member) => !other.members.includes(member));

    if (missing.length > 0 || extra.length > 0) {
      differences.push(
        `${answer.name}: ${nameOfTheGeneratedSide} answered with [${answer.members.join(', ')}], the hand-built one with [${other.members.join(', ')}]`,
      );
    }
  });

  return differences;
}
