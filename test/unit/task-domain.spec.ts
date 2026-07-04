import { amendTask } from '../../src/capabilities/task-management/domain/amend-task';
import { applyClassification } from '../../src/capabilities/task-management/domain/apply-classification';
import { createTask } from '../../src/capabilities/task-management/domain/create-task';
import type { TaskCreation } from '../../src/capabilities/task-management/domain/create-task';
import type { Task } from '../../src/capabilities/task-management/domain/task';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../src/capabilities/task-management/domain/task-values';
import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const T0 = new Date('2026-10-25T09:14:02.771Z');
const T1 = new Date('2026-10-25T09:15:40.208Z');

function aCreation(overrides: Partial<TaskCreation> = {}): TaskCreation {
  return { ownerId: OWNER, title: 'Checkout returns 500 on empty cart', now: T0, ...overrides };
}

function detailsOf(error: unknown): readonly ErrorDetail[] {
  if (error instanceof ValidationFailedError) {
    return error.details ?? [];
  }
  throw error;
}

function refusalOf(creation: TaskCreation): readonly ErrorDetail[] {
  try {
    createTask(creation);
  } catch (error) {
    return detailsOf(error);
  }
  throw new Error('the task was created but a refusal was expected');
}

function aTask(overrides: Partial<Task> = {}): Task {
  return {
    id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
    ownerId: OWNER,
    title: 'Original',
    description: 'The original description',
    status: 'open',
    priority: null,
    category: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

describe('the task domain model', () => {
  describe('the closed value sets', () => {
    it('permits exactly three statuses, three priorities and five categories', () => {
      expect([...TASK_STATUSES]).toEqual(['open', 'in_progress', 'done']);
      expect([...TASK_PRIORITIES]).toEqual(['low', 'medium', 'high']);
      expect([...TASK_CATEGORIES]).toEqual(['bug', 'feature', 'chore', 'research', 'other']);
    });
  });

  describe('creating a task', () => {
    it('applies the default status, leaves the priority and the category unset and gives it an empty description', () => {
      const task = createTask(aCreation());

      expect(task.status).toBe('open');
      expect(task.priority).toBeNull();
      expect(task.category).toBeNull();
      expect(task.description).toBe('');
      expect(task.createdAt).toBe(T0);
      expect(task.updatedAt).toBe(T0);
      expect(task.ownerId).toBe(OWNER);
    });

    it('carries a unique identifier', () => {
      const first = createTask(aCreation());
      const second = createTask(aCreation());

      expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
      expect(first.id).not.toBe(second.id);
    });

    it('accepts every permitted status, priority and category and stores the value it was given', () => {
      for (const status of TASK_STATUSES) {
        for (const priority of TASK_PRIORITIES) {
          for (const category of TASK_CATEGORIES) {
            const task = createTask(aCreation({ status, priority, category }));

            expect(task.status).toBe(status);
            expect(task.priority).toBe(priority);
            expect(task.category).toBe(category);
          }
        }
      }
    });

    it('keeps the title it was given and trims it', () => {
      expect(createTask(aCreation({ title: '  Checkout returns 500  ' })).title).toBe('Checkout returns 500');
    });
  });

  describe('the title', () => {
    it('accepts a title of one character and of two hundred', () => {
      expect(() => createTask(aCreation({ title: 'a' }))).not.toThrow();
      expect(() => createTask(aCreation({ title: 'a'.repeat(200) }))).not.toThrow();
    });

    it('refuses a title of no characters, of two hundred and one, and one that is only whitespace', () => {
      for (const title of ['', 'a'.repeat(201), '   \t\n  ']) {
        expect(refusalOf(aCreation({ title })).map((detail) => detail.field)).toContain('title');
      }
    });

    it('refuses a task with no title at all', () => {
      expect(refusalOf(aCreation({ title: undefined })).map((detail) => detail.field)).toContain('title');
    });

    it('measures the bound on the trimmed title', () => {
      expect(() => createTask(aCreation({ title: `  ${'a'.repeat(200)}  ` }))).not.toThrow();
      expect(refusalOf(aCreation({ title: `  ${'a'.repeat(201)}  ` })).map((detail) => detail.field)).toContain(
        'title',
      );
    });
  });

  describe('the description', () => {
    it('accepts a description of no characters, of three thousand nine hundred and ninety-nine and of four thousand', () => {
      for (const length of [0, 3999, 4000]) {
        expect(() => createTask(aCreation({ description: 'a'.repeat(length) }))).not.toThrow();
      }
    });

    it('refuses a description of four thousand and one characters', () => {
      expect(refusalOf(aCreation({ description: 'a'.repeat(4001) })).map((detail) => detail.field)).toContain(
        'description',
      );
    });
  });

  describe('the closed sets', () => {
    it('names every offending field in one refusal', () => {
      const details = refusalOf(aCreation({ status: 'archived', priority: 'urgent', category: 'ui-polish' }));

      expect(details.map((detail) => detail.field).sort()).toEqual(['category', 'priority', 'status']);
    });

    it('refuses every value outside the status set, naming the status', () => {
      for (const status of ['archived', 'Open', 'OPEN', 'in progress', 'in-progress', '', 'closed', '0', 'done ']) {
        expect(refusalOf(aCreation({ status })).map((detail) => detail.field)).toContain('status');
      }
    });

    it('refuses every value outside the priority set, naming the priority', () => {
      for (const priority of ['urgent', 'critical', 'Low', 'LOW', 'none', '', 'highest', 'medium ']) {
        expect(refusalOf(aCreation({ priority })).map((detail) => detail.field)).toContain('priority');
      }
    });

    it('refuses every value outside the category set, naming the category', () => {
      for (const category of ['ui-polish', 'Bug', 'BUG', 'docs', '', 'feature-request', 'other ']) {
        expect(refusalOf(aCreation({ category })).map((detail) => detail.field)).toContain('category');
      }
    });
  });

  describe('amending a task', () => {
    it('changes only the field the caller named', () => {
      const task = aTask({ priority: 'high', category: 'bug' });

      const amended = amendTask(task, [{ field: 'status', value: 'in_progress' }], T1);

      expect(amended.status).toBe('in_progress');
      expect(amended.title).toBe(task.title);
      expect(amended.description).toBe(task.description);
      expect(amended.priority).toBe('high');
      expect(amended.category).toBe('bug');
      expect(amended.createdAt).toBe(T0);
      expect(amended.updatedAt).toBe(T1);
      expect(amended.ownerId).toBe(task.ownerId);
    });

    it('clears the category when the caller sets it to null', () => {
      const amended = amendTask(aTask({ category: 'bug' }), [{ field: 'category', value: null }], T1);

      expect(amended.category).toBeNull();
    });

    it('clears the priority when the caller sets it to null', () => {
      const amended = amendTask(aTask({ priority: 'high' }), [{ field: 'priority', value: null }], T1);

      expect(amended.priority).toBeNull();
    });

    it('preserves the category when the caller names no category', () => {
      const amended = amendTask(aTask({ category: 'bug' }), [{ field: 'status', value: 'done' }], T1);

      expect(amended.category).toBe('bug');
    });

    it('clears the description to the empty string when the caller sets it to null', () => {
      const amended = amendTask(aTask(), [{ field: 'description', value: null }], T1);

      expect(amended.description).toBe('');
    });

    it('replaces the description when the caller sets it to a value', () => {
      const amended = amendTask(aTask(), [{ field: 'description', value: 'A new body' }], T1);

      expect(amended.description).toBe('A new body');
    });

    it('refuses a change that names a field the task does not have', () => {
      expect(() => amendTask(aTask(), [{ field: 'ownerId', value: 'another-account' }], T1)).toThrow(
        ValidationFailedError,
      );
      expect(() => amendTask(aTask(), [{ field: 'owner', value: 'another-account' }], T1)).toThrow(
        ValidationFailedError,
      );
    });

    it('refuses a change that names an unknown field and names it', () => {
      try {
        amendTask(aTask(), [{ field: 'urgency', value: 'high' }], T1);
        throw new Error('the amendment succeeded but a refusal was expected');
      } catch (error) {
        expect(detailsOf(error).map((detail) => detail.field)).toContain('urgency');
      }
    });

    it('leaves the task untouched when the change set is empty', () => {
      const task = aTask();

      const amended = amendTask(task, [], T1);

      expect(amended).toEqual(task);
      expect(amended.updatedAt).toBe(T0);
    });

    it('leaves every member of the task untouched when the amendment is refused', () => {
      const task = aTask({ priority: 'high', category: 'bug' });

      expect(() =>
        amendTask(
          task,
          [
            { field: 'status', value: 'archived' },
            { field: 'title', value: 'a'.repeat(201) },
          ],
          T1,
        ),
      ).toThrow(ValidationFailedError);

      expect(task).toEqual(aTask({ priority: 'high', category: 'bug' }));
      expect(task.updatedAt).toBe(T0);
      expect(task.createdAt).toBe(T0);
    });

    it('names every offending field in one refusal', () => {
      try {
        amendTask(
          aTask(),
          [
            { field: 'status', value: 'archived' },
            { field: 'title', value: 'a'.repeat(201) },
          ],
          T1,
        );
        throw new Error('the amendment succeeded but a refusal was expected');
      } catch (error) {
        expect(
          detailsOf(error)
            .map((detail) => detail.field)
            .sort(),
        ).toEqual(['status', 'title']);
      }
    });

    it('permits every transition between the statuses', () => {
      for (const from of TASK_STATUSES) {
        for (const to of TASK_STATUSES) {
          const amended = amendTask(aTask({ status: from }), [{ field: 'status', value: to }], T1);

          expect(amended.status).toBe(to);
        }
      }
    });
  });

  describe('applying a classification', () => {
    it('replaces the category and the priority and preserves everything else', () => {
      const task = aTask({ description: 'A body', status: 'in_progress', category: 'chore', priority: 'low' });

      const classified = applyClassification(task, { category: 'bug', priority: 'high' }, T1);

      expect(classified.category).toBe('bug');
      expect(classified.priority).toBe('high');
      expect(classified.title).toBe(task.title);
      expect(classified.description).toBe(task.description);
      expect(classified.status).toBe(task.status);
      expect(classified.ownerId).toBe(task.ownerId);
      expect(classified.id).toBe(task.id);
    });

    it('advances the update timestamp and leaves the creation timestamp alone', () => {
      const classified = applyClassification(aTask(), { category: 'bug', priority: 'high' }, T1);

      expect(classified.updatedAt).toBe(T1);
      expect(classified.createdAt).toBe(T0);
    });
  });
});
