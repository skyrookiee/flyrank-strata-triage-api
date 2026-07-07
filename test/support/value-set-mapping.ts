export interface ValueSet {
  readonly name: string;
  readonly values: readonly string[];
}

export interface ValueSetDifference {
  readonly refused: readonly string[];
  readonly unused: readonly string[];
  readonly absent: readonly string[];
  readonly extra: readonly string[];
}

export function compareValueSets(service: readonly ValueSet[], database: readonly ValueSet[]): ValueSetDifference {
  const refused: string[] = [];
  const unused: string[] = [];
  const absent: string[] = [];
  const extra: string[] = [];

  for (const set of service) {
    const counterpart = database.find((candidate) => candidate.name === set.name);

    if (counterpart === undefined) {
      absent.push(set.name);
      continue;
    }

    for (const value of set.values) {
      if (!counterpart.values.includes(value)) {
        refused.push(`${set.name}.${value}`);
      }
    }
  }

  for (const set of database) {
    const counterpart = service.find((candidate) => candidate.name === set.name);

    if (counterpart === undefined) {
      extra.push(set.name);
      continue;
    }

    for (const value of set.values) {
      if (!counterpart.values.includes(value)) {
        unused.push(`${set.name}.${value}`);
      }
    }
  }

  return {
    refused: refused.sort(),
    unused: unused.sort(),
    absent: absent.sort(),
    extra: extra.sort(),
  };
}
