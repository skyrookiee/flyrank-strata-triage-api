export interface SchemaColumn {
  readonly name: string;
  readonly type: string;
  readonly nullable: boolean;
}

export interface SchemaForeignKey {
  readonly column: string;
  readonly references: string;
  readonly onDelete: string;
}

export interface SchemaCheck {
  readonly values: readonly string[];
}

export interface SchemaTable {
  readonly name: string;
  readonly columns: readonly SchemaColumn[];
  readonly primaryKey: readonly string[];
  readonly foreignKeys: readonly SchemaForeignKey[];
  readonly uniqueKeys: readonly (readonly string[])[];
  readonly checks: readonly SchemaCheck[];
}

export interface Schema {
  readonly tables: readonly SchemaTable[];
  readonly enums: Readonly<Record<string, readonly string[]>>;
}

export function valuesOfCheck(check: string): string[] {
  const values: string[] = [];
  const pattern = /'([^']*)'/g;
  let match = pattern.exec(check);

  while (match !== null) {
    if (!values.includes(match[1] as string)) {
      values.push(match[1] as string);
    }

    match = pattern.exec(check);
  }

  return values.sort();
}

export function compareSchemas(generated: Schema, handBuilt: Schema): string[] {
  const differences: string[] = [];
  const generatedTables = new Map(generated.tables.map((table) => [table.name, table]));
  const handBuiltTables = new Map(handBuilt.tables.map((table) => [table.name, table]));

  for (const name of [...generatedTables.keys()].sort()) {
    if (!handBuiltTables.has(name)) {
      differences.push(`the table ${name} is in the generated schema and not in the hand-built one`);
    }
  }

  for (const name of [...handBuiltTables.keys()].sort()) {
    if (!generatedTables.has(name)) {
      differences.push(`the table ${name} is in the hand-built schema and not in the generated one`);
    }
  }

  for (const [name, generatedTable] of [...generatedTables.entries()].sort()) {
    const handBuiltTable = handBuiltTables.get(name);

    if (handBuiltTable === undefined) {
      continue;
    }

    differences.push(...compareTable(name, generatedTable, handBuiltTable));
  }

  differences.push(...compareEnums(generated.enums, handBuilt.enums));

  return differences;
}

function compareTable(name: string, generated: SchemaTable, handBuilt: SchemaTable): string[] {
  const differences: string[] = [];
  const generatedColumns = new Map(generated.columns.map((column) => [column.name, column]));
  const handBuiltColumns = new Map(handBuilt.columns.map((column) => [column.name, column]));

  for (const columnName of [...generatedColumns.keys()].sort()) {
    if (!handBuiltColumns.has(columnName)) {
      differences.push(`the table ${name} has the column ${columnName} and the hand-built one does not`);
    }
  }

  for (const columnName of [...handBuiltColumns.keys()].sort()) {
    if (!generatedColumns.has(columnName)) {
      differences.push(`the table ${name} does not have the column ${columnName} and the hand-built one does`);
    }
  }

  for (const [columnName, generatedColumn] of [...generatedColumns.entries()].sort()) {
    const handBuiltColumn = handBuiltColumns.get(columnName);

    if (handBuiltColumn === undefined) {
      continue;
    }

    if (generatedColumn.type !== handBuiltColumn.type) {
      differences.push(
        `the column ${name}.${columnName} is ${generatedColumn.type} in the generated schema and ${handBuiltColumn.type} in the hand-built one`,
      );
    }

    if (generatedColumn.nullable !== handBuiltColumn.nullable) {
      differences.push(
        `the column ${name}.${columnName} is ${generatedColumn.nullable ? 'nullable' : 'not nullable'} in the generated schema and ${handBuiltColumn.nullable ? 'nullable' : 'not nullable'} in the hand-built one`,
      );
    }
  }

  if (generated.primaryKey.join(',') !== handBuilt.primaryKey.join(',')) {
    differences.push(
      `the primary key of ${name} is [${generated.primaryKey.join(', ')}] in the generated schema and [${handBuilt.primaryKey.join(', ')}] in the hand-built one`,
    );
  }

  differences.push(...compareForeignKeys(name, generated.foreignKeys, handBuilt.foreignKeys));
  differences.push(...compareUniqueKeys(name, generated.uniqueKeys, handBuilt.uniqueKeys));
  differences.push(...compareChecks(name, generated.checks, handBuilt.checks));

  return differences;
}

function compareForeignKeys(
  name: string,
  generated: readonly SchemaForeignKey[],
  handBuilt: readonly SchemaForeignKey[],
): string[] {
  const differences: string[] = [];
  const described = (key: SchemaForeignKey): string => `${key.column} → ${key.references} on delete ${key.onDelete}`;
  const generatedKeys = generated.map(described).sort();
  const handBuiltKeys = handBuilt.map(described).sort();

  for (const key of generatedKeys) {
    if (!handBuiltKeys.includes(key)) {
      differences.push(`the table ${name} has the foreign key ${key} and the hand-built one does not`);
    }
  }

  for (const key of handBuiltKeys) {
    if (!generatedKeys.includes(key)) {
      differences.push(`the table ${name} does not have the foreign key ${key} and the hand-built one does`);
    }
  }

  return differences;
}

function compareUniqueKeys(
  name: string,
  generated: readonly (readonly string[])[],
  handBuilt: readonly (readonly string[])[],
): string[] {
  const differences: string[] = [];
  const generatedKeys = generated.map((key) => key.join(',')).sort();
  const handBuiltKeys = handBuilt.map((key) => key.join(',')).sort();

  for (const key of generatedKeys) {
    if (!handBuiltKeys.includes(key)) {
      differences.push(`the table ${name} has the unique key (${key}) and the hand-built one does not`);
    }
  }

  for (const key of handBuiltKeys) {
    if (!generatedKeys.includes(key)) {
      differences.push(`the table ${name} does not have the unique key (${key}) and the hand-built one does`);
    }
  }

  return differences;
}

function compareChecks(name: string, generated: readonly SchemaCheck[], handBuilt: readonly SchemaCheck[]): string[] {
  const differences: string[] = [];
  const described = (check: SchemaCheck): string => [...check.values].sort().join(', ');
  const generatedChecks = generated.map(described).sort();
  const handBuiltChecks = handBuilt.map(described).sort();

  for (const check of generatedChecks) {
    if (!handBuiltChecks.includes(check)) {
      differences.push(`the table ${name} has a check that allows [${check}] and the hand-built one does not`);
    }
  }

  for (const check of handBuiltChecks) {
    if (!generatedChecks.includes(check)) {
      differences.push(`the table ${name} does not have a check that allows [${check}] and the hand-built one does`);
    }
  }

  return differences;
}

function compareEnums(
  generated: Readonly<Record<string, readonly string[]>>,
  handBuilt: Readonly<Record<string, readonly string[]>>,
): string[] {
  const differences: string[] = [];

  for (const name of Object.keys(generated).sort()) {
    if (handBuilt[name] === undefined) {
      differences.push(`the value set ${name} is in the generated schema and not in the hand-built one`);
      continue;
    }

    const generatedValues = [...(generated[name] as readonly string[])].sort();
    const handBuiltValues = [...handBuilt[name]].sort();

    if (generatedValues.join(',') !== handBuiltValues.join(',')) {
      differences.push(
        `the value set ${name} holds [${generatedValues.join(', ')}] in the generated schema and [${handBuiltValues.join(', ')}] in the hand-built one`,
      );
    }
  }

  for (const name of Object.keys(handBuilt).sort()) {
    if (generated[name] === undefined) {
      differences.push(`the value set ${name} is in the hand-built schema and not in the generated one`);
    }
  }

  return differences;
}
