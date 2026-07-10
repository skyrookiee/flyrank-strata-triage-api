import { compareSchemas, valuesOfCheck } from '../rematch/schema';
import type { Schema } from '../rematch/schema';

describe('the schemas', () => {
  const handBuilt: Schema = {
    tables: [
      {
        name: 'tasks',
        columns: [
          { name: 'id', type: 'uuid', nullable: false },
          { name: 'owner_id', type: 'uuid', nullable: false },
          { name: 'status', type: 'task_status', nullable: false },
          { name: 'priority', type: 'task_priority', nullable: true },
        ],
        primaryKey: ['id'],
        foreignKeys: [{ column: 'owner_id', references: 'users.id', onDelete: 'CASCADE' }],
        uniqueKeys: [['owner_id', 'status']],
        checks: [{ values: ['open', 'in_progress', 'done'] }],
      },
    ],
    enums: {
      task_status: ['open', 'in_progress', 'done'],
      task_priority: ['low', 'medium', 'high'],
    },
  };

  describe('the values a check allows', () => {
    it('names the values the rule mentions', () => {
      expect(
        valuesOfCheck(
          "((state)::text = ANY ((ARRAY['running'::character varying, 'completed'::character varying])::text[])",
        ),
      ).toEqual(['completed', 'running']);
    });

    it('names nothing for a rule that mentions no value', () => {
      expect(valuesOfCheck("((btrim((title)::text) <> (''::text))")).toEqual(['']);
    });
  });

  describe('the difference between two schemas', () => {
    it('reports nothing when the two are the same', () => {
      expect(compareSchemas(handBuilt, handBuilt)).toEqual([]);
    });

    it('names a table the generated schema has and the hand-built one does not', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [
          ...handBuilt.tables,
          {
            ...handBuilt.tables[0]!,
            name: 'notes',
            columns: [],
            primaryKey: [],
            foreignKeys: [],
            uniqueKeys: [],
            checks: [],
          },
        ],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the table notes is in the generated schema and not in the hand-built one',
      ]);
    });

    it('names a table the hand-built schema has and the generated one does not', () => {
      const generated: Schema = { ...handBuilt, tables: [] };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the table tasks is in the hand-built schema and not in the generated one',
      ]);
    });

    it('names a column the generated schema has and the hand-built one does not', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [
          {
            ...handBuilt.tables[0]!,
            columns: [...handBuilt.tables[0]!.columns, { name: 'estimate', type: 'integer', nullable: true }],
          },
        ],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the table tasks has the column estimate and the hand-built one does not',
      ]);
    });

    it('names a column whose type differs', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [
          {
            ...handBuilt.tables[0]!,
            columns: handBuilt.tables[0]!.columns.map((column) =>
              column.name === 'id' ? { ...column, type: 'varchar(36)' } : column,
            ),
          },
        ],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the column tasks.id is varchar(36) in the generated schema and uuid in the hand-built one',
      ]);
    });

    it('names a column whose nullability differs', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [
          {
            ...handBuilt.tables[0]!,
            columns: handBuilt.tables[0]!.columns.map((column) =>
              column.name === 'priority' ? { ...column, nullable: false } : column,
            ),
          },
        ],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the column tasks.priority is not nullable in the generated schema and nullable in the hand-built one',
      ]);
    });

    it('names a foreign key the generated schema does not have', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [{ ...handBuilt.tables[0]!, foreignKeys: [] }],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the table tasks does not have the foreign key owner_id → users.id on delete CASCADE and the hand-built one does',
      ]);
    });

    it('names a value set that allows a different set of values', () => {
      const generated: Schema = {
        ...handBuilt,
        enums: { ...handBuilt.enums, task_status: ['open', 'in_progress', 'done', 'cancelled'] },
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the value set task_status holds [cancelled, done, in_progress, open] in the generated schema and [done, in_progress, open] in the hand-built one',
      ]);
    });

    it('does not report the wording of a check, only the values it allows', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [
          {
            ...handBuilt.tables[0]!,
            checks: [{ values: ['done', 'in_progress', 'open'] }],
          },
        ],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([]);
    });

    it('reports a check that allows a value the hand-built one does not', () => {
      const generated: Schema = {
        ...handBuilt,
        tables: [
          {
            ...handBuilt.tables[0]!,
            checks: [{ values: ['open', 'in_progress', 'done', 'cancelled'] }],
          },
        ],
      };

      expect(compareSchemas(generated, handBuilt)).toEqual([
        'the table tasks has a check that allows [cancelled, done, in_progress, open] and the hand-built one does not',
        'the table tasks does not have a check that allows [done, in_progress, open] and the hand-built one does',
      ]);
    });
  });
});
