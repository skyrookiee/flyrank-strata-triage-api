import type { ErrorDetail } from '../../src/capabilities/service-runtime/errors/error-catalogue';
import { ValidationFailedError } from '../../src/capabilities/service-runtime/errors/service-error';
import type { TaskChange } from '../../src/capabilities/task-management/domain/task-rules';
import {
  parseTaskListing,
  validateTaskAmendment,
  validateTaskCreation,
  validateTaskReplacement,
} from '../../src/capabilities/task-management/task-request';

function detailsOf(validate: (body: unknown) => unknown, body: unknown): readonly ErrorDetail[] {
  try {
    validate(body);
  } catch (error) {
    if (error instanceof ValidationFailedError) {
      return error.details ?? [];
    }
    throw error;
  }
  throw new Error('the payload was accepted but a refusal was expected');
}

function fieldsOf(validate: (body: unknown) => unknown, body: unknown): string[] {
  return detailsOf(validate, body)
    .map((detail) => detail.field)
    .sort();
}

describe('the create request', () => {
  it('accepts a payload with every member and hands the values on', () => {
    const creation = validateTaskCreation({
      title: 'Checkout returns 500 on empty cart',
      description: 'Reproduced on staging',
      status: 'in_progress',
      priority: 'high',
      category: 'bug',
    });

    expect(creation.title).toBe('Checkout returns 500 on empty cart');
    expect(creation.description).toBe('Reproduced on staging');
    expect(creation.status).toBe('in_progress');
    expect(creation.priority).toBe('high');
    expect(creation.category).toBe('bug');
  });

  it('accepts a payload with a title alone and answers the contract defaults', () => {
    const creation = validateTaskCreation({ title: 'Rename the logo' });

    expect(creation.description).toBe('');
    expect(creation.status).toBe('open');
    expect(creation.priority).toBeNull();
    expect(creation.category).toBeNull();
    expect(creation.dueAt).toBeNull();
  });

  it('accepts the date the task is due and hands it on', () => {
    const creation = validateTaskCreation({ title: 'Rename the logo', dueAt: '2026-10-21T12:00:00.000Z' });

    expect(creation.dueAt).toBe('2026-10-21T12:00:00.000Z');
  });

  it('accepts a task with no date it is due', () => {
    const creation = validateTaskCreation({ title: 'Rename the logo', dueAt: null });

    expect(creation.dueAt).toBeNull();
  });

  it('refuses a date that is not a moment and names the field', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', dueAt: 'not-a-moment' })).toEqual(['dueAt']);
  });

  it('refuses a payload with no title and names the field', () => {
    expect(fieldsOf(validateTaskCreation, {})).toEqual(['title']);
  });

  it('refuses a title of whitespace and names the field', () => {
    expect(fieldsOf(validateTaskCreation, { title: '   ' })).toEqual(['title']);
  });

  it('refuses a title of two hundred and one characters and names the field', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'a'.repeat(201) })).toEqual(['title']);
  });

  it('refuses an unknown status and names the field', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', status: 'archived' })).toEqual(['status']);
  });

  it('refuses an unknown priority and names the field', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', priority: 'urgent' })).toEqual(['priority']);
  });

  it('refuses an unknown category and names the field', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', category: 'ui-polish' })).toEqual(['category']);
  });

  it('names every offending field in one refusal', () => {
    expect(
      fieldsOf(validateTaskCreation, { title: '  ', status: 'archived', priority: 'urgent', category: 'ui-polish' }),
    ).toEqual(['category', 'priority', 'status', 'title']);
  });

  it('refuses a body that is not an object and names the body', () => {
    expect(fieldsOf(validateTaskCreation, 'not an object')).toEqual(['body']);
    expect(fieldsOf(validateTaskCreation, ['A task'])).toEqual(['body']);
    expect(fieldsOf(validateTaskCreation, null)).toEqual(['body']);
  });

  it('refuses a body that carries an owner member and names it', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', ownerId: 'someone-else' })).toEqual(['ownerId']);
    expect(fieldsOf(validateTaskCreation, { title: 'A task', owner: 'someone-else' })).toEqual(['owner']);
    expect(fieldsOf(validateTaskCreation, { title: 'A task', userId: 'someone-else' })).toEqual(['userId']);
  });

  it('refuses a body that carries a member the service owns and names it', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f' })).toEqual([
      'id',
    ]);
    expect(fieldsOf(validateTaskCreation, { title: 'A task', createdAt: '2026-10-25T09:14:02.771Z' })).toEqual([
      'createdAt',
    ]);
    expect(fieldsOf(validateTaskCreation, { title: 'A task', updatedAt: '2026-10-25T09:14:02.771Z' })).toEqual([
      'updatedAt',
    ]);
  });

  it('names the owner member and the broken title in one refusal', () => {
    expect(fieldsOf(validateTaskCreation, { title: '  ', ownerId: 'someone-else' })).toEqual(['ownerId', 'title']);
  });

  it('refuses a member the task does not have and names it', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', role: 'admin' })).toEqual(['role']);
  });
});

describe('the replacement request', () => {
  it('accepts a title alone and resets every optional member', () => {
    expect(validateTaskReplacement({ title: 'A replacement' })).toEqual({
      title: 'A replacement',
      description: '',
      status: 'open',
      priority: null,
      category: null,
      dueAt: null,
      archived: false,
    });
  });

  it('maps done onto the lifecycle when status is not named', () => {
    expect(validateTaskReplacement({ title: 'A done task', done: true }).status).toBe('done');
    expect(validateTaskReplacement({ title: 'An open task', done: false }).status).toBe('open');
  });

  it('lets status win over done when both are named', () => {
    expect(validateTaskReplacement({ title: 'A task', status: 'in_progress', done: true }).status).toBe('in_progress');
  });

  it('accepts archived and refuses a non-boolean archived', () => {
    expect(validateTaskReplacement({ title: 'A task', archived: true }).archived).toBe(true);
    expect(fieldsOf(validateTaskReplacement, { title: 'A task', archived: 'yes' })).toEqual(['archived']);
  });

  it('refuses a non-boolean done and names it', () => {
    expect(fieldsOf(validateTaskReplacement, { title: 'A task', done: 'yes' })).toEqual(['done']);
  });

  it('refuses a body with no title and names it', () => {
    expect(fieldsOf(validateTaskReplacement, { description: 'A body' })).toContain('title');
  });

  it('refuses a body that is not an object', () => {
    expect(fieldsOf(validateTaskReplacement, null)).toEqual(['body']);
  });
});

describe('the update request', () => {
  it('leaves a member the body does not name alone', () => {
    const changes = validateTaskAmendment({ status: 'in_progress' });

    expect(changes).toEqual([{ field: 'status', value: 'in_progress' }]);
  });

  it('clears a member the body names with null', () => {
    const changes = validateTaskAmendment({ category: null });

    expect(changes).toEqual([{ field: 'category', value: null }]);
  });

  it('replaces a member the body names with a value', () => {
    const changes = validateTaskAmendment({ priority: 'medium' });

    expect(changes).toEqual([{ field: 'priority', value: 'medium' }]);
  });

  it('tells an absent member, a null member and a valued member apart', () => {
    const changes = validateTaskAmendment({ title: 'A better title', category: null, priority: 'high' });

    expect(changes).toEqual([
      { field: 'title', value: 'A better title' },
      { field: 'category', value: null },
      { field: 'priority', value: 'high' },
    ]);
  });

  it('puts the task away when the caller says it is put away', () => {
    const changes = validateTaskAmendment({ archived: true });

    expect(changes).toEqual([{ field: 'archived', value: true }]);
  });

  it('refuses a putting away that is neither true nor false', () => {
    expect(fieldsOf(validateTaskAmendment, { archived: 'yes' })).toEqual(['archived']);
  });

  it('refuses a task that is made already put away', () => {
    expect(fieldsOf(validateTaskCreation, { title: 'A task', archived: true })).toEqual(['archived']);
  });

  it('names no change at all for a body that names no updatable field', () => {
    expect(() => validateTaskAmendment({})).toThrow(ValidationFailedError);
    expect(fieldsOf(validateTaskAmendment, {})).toEqual(['body']);
  });

  it('refuses a body that names a member the service owns and names it', () => {
    expect(fieldsOf(validateTaskAmendment, { id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f' })).toEqual(['id']);
    expect(fieldsOf(validateTaskAmendment, { createdAt: '2026-10-25T09:14:02.771Z' })).toEqual(['createdAt']);
    expect(fieldsOf(validateTaskAmendment, { updatedAt: '2026-10-25T09:14:02.771Z' })).toEqual(['updatedAt']);
  });

  it('refuses a member the task does not have and names it', () => {
    expect(fieldsOf(validateTaskAmendment, { role: 'admin' })).toEqual(['role']);
  });

  it('refuses a value the domain refuses and names the field', () => {
    expect(fieldsOf(validateTaskAmendment, { status: 'archived' })).toEqual(['status']);
    expect(fieldsOf(validateTaskAmendment, { priority: 'urgent' })).toEqual(['priority']);
    expect(fieldsOf(validateTaskAmendment, { category: 'ui-polish' })).toEqual(['category']);
    expect(fieldsOf(validateTaskAmendment, { title: 'a'.repeat(201) })).toEqual(['title']);
  });

  it('names every offending field in one refusal', () => {
    expect(fieldsOf(validateTaskAmendment, { title: '  ', status: 'archived' })).toEqual(['status', 'title']);
  });

  it('refuses a body that is not an object and names the body', () => {
    expect(fieldsOf(validateTaskAmendment, 'not an object')).toEqual(['body']);
    expect(fieldsOf(validateTaskAmendment, null)).toEqual(['body']);
  });

  it('hands on the changes in the shape the domain takes', () => {
    const changes: TaskChange[] = validateTaskAmendment({ description: null });

    expect(changes[0]?.field).toBe('description');
    expect(changes[0]?.value).toBeNull();
  });
});

describe('the listing request', () => {
  it('answers the documented defaults when the caller names no parameter', () => {
    const listing = parseTaskListing({});

    expect(listing).toEqual({
      status: null,
      category: null,
      priority: null,
      due: null,
      archived: null,
      search: null,
      sort: null,
      page: 1,
      pageSize: 20,
    });
  });

  it('carries the order the caller named', () => {
    expect(parseTaskListing({ sort: 'due' }).sort).toBe('due');
    expect(parseTaskListing({ sort: 'created' }).sort).toBe('created');
    expect(parseTaskListing({}).sort).toBeNull();
  });

  it('refuses an order it does not know', () => {
    expect(() => parseTaskListing({ sort: 'by-vibes' })).toThrow(ValidationFailedError);
  });

  it('carries the filter the caller named', () => {
    const listing = parseTaskListing({ status: 'in_progress', category: 'bug', priority: 'high' });

    expect(listing.status).toBe('in_progress');
    expect(listing.category).toBe('bug');
    expect(listing.priority).toBe('high');
  });

  it('carries the filter that says when a task is due', () => {
    expect(parseTaskListing({ due: 'overdue' }).due).toBe('overdue');
    expect(parseTaskListing({ due: 'upcoming' }).due).toBe('upcoming');
    expect(parseTaskListing({ due: 'none' }).due).toBe('none');
  });

  it('carries the filter that says whether a task is put away', () => {
    expect(parseTaskListing({ archived: 'true' }).archived).toBe(true);
    expect(parseTaskListing({ archived: 'false' }).archived).toBe(false);
  });

  it('refuses a filter that says whether a task is put away and that it does not know', () => {
    expect(fieldsOf(parseTaskListing, { archived: 'maybe' })).toEqual(['archived']);
    expect(detailsOf(parseTaskListing, { archived: 'maybe' })[0]?.message).toBe('must be true or false');
  });

  it('refuses a filter that says when a task is due and that it does not know', () => {
    expect(fieldsOf(parseTaskListing, { due: 'late' })).toEqual(['due']);
    expect(detailsOf(parseTaskListing, { due: 'late' })[0]?.message).toBe('must be one of: overdue, upcoming, none');
  });

  it('refuses a filter outside the closed set and names it', () => {
    expect(fieldsOf(parseTaskListing, { status: 'opened' })).toEqual(['status']);
    expect(fieldsOf(parseTaskListing, { category: 'ui-polish' })).toEqual(['category']);
    expect(fieldsOf(parseTaskListing, { priority: 'urgent' })).toEqual(['priority']);
  });

  it('refuses a filter outside the closed set with the domain message', () => {
    expect(detailsOf(parseTaskListing, { status: 'opened' })[0]?.message).toBe(
      'must be one of: open, in_progress, done',
    );
    expect(detailsOf(parseTaskListing, { category: 'ui-polish' })[0]?.message).toBe(
      'must be one of: bug, feature, chore, research, other',
    );
    expect(detailsOf(parseTaskListing, { priority: 'urgent' })[0]?.message).toBe('must be one of: low, medium, high');
  });

  it('carries the search term the caller wrote', () => {
    expect(parseTaskListing({ search: 'checkout' }).search).toBe('checkout');
  });

  it('passes a long search term on unchanged, because the statement is what measures it', () => {
    const listing = parseTaskListing({ search: 'a'.repeat(300) });

    expect(listing.search).toHaveLength(300);
  });

  it('refuses a parameter that was written more than once and names it', () => {
    expect(fieldsOf(parseTaskListing, { status: ['open', 'done'] })).toEqual(['status']);
    expect(fieldsOf(parseTaskListing, { pageSize: ['20', '30'] })).toEqual(['pageSize']);
  });

  it('carries the page and the page size the caller named', () => {
    const listing = parseTaskListing({ page: '3', pageSize: '50' });

    expect(listing.page).toBe(3);
    expect(listing.pageSize).toBe(50);
  });

  it('accepts the smallest and the largest permitted page and page size', () => {
    expect(parseTaskListing({ page: '1', pageSize: '1' })).toMatchObject({ page: 1, pageSize: 1 });
    expect(parseTaskListing({ page: '1', pageSize: '100' })).toMatchObject({ page: 1, pageSize: 100 });
  });

  it('refuses a value that is not a plain string and names it', () => {
    expect(fieldsOf(parseTaskListing, { page: 3 })).toEqual(['page']);
  });

  it('refuses a page below one and names it', () => {
    expect(fieldsOf(parseTaskListing, { page: 0 })).toEqual(['page']);
    expect(fieldsOf(parseTaskListing, { page: -1 })).toEqual(['page']);
  });

  it('refuses a page size below one and names it', () => {
    expect(fieldsOf(parseTaskListing, { pageSize: 0 })).toEqual(['pageSize']);
  });

  it('refuses a page size above one hundred and names it', () => {
    expect(fieldsOf(parseTaskListing, { pageSize: 101 })).toEqual(['pageSize']);
  });

  it('refuses a value that is not a whole number and names it', () => {
    expect(fieldsOf(parseTaskListing, { page: '1.5' })).toEqual(['page']);
    expect(fieldsOf(parseTaskListing, { page: 'two' })).toEqual(['page']);
    expect(fieldsOf(parseTaskListing, { pageSize: 'twenty' })).toEqual(['pageSize']);
  });

  it('refuses a parameter the listing does not accept and names it', () => {
    expect(fieldsOf(parseTaskListing, { unknown: '1' })).toEqual(['unknown']);
    expect(fieldsOf(parseTaskListing, { pageNumber: 2 })).toEqual(['pageNumber']);
  });

  it('names every offending parameter in one refusal', () => {
    expect(fieldsOf(parseTaskListing, { status: 'opened', pageSize: 101, unknown: '1' })).toEqual([
      'pageSize',
      'status',
      'unknown',
    ]);
  });

  it('never answers a refusal with an empty detail list', () => {
    expect(detailsOf(parseTaskListing, { page: 0 }).length).toBeGreaterThan(0);
  });
});
