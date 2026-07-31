import type { Task } from '../../src/capabilities/task-management/domain/task';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../../src/capabilities/task-management/domain/task-values';
import type { TaskPage } from '../../src/capabilities/task-management/persistence/task.repository';
import { toTaskPageResponse, toTaskResponse } from '../../src/capabilities/task-management/task-response';

const OWNER = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const T0 = new Date('2026-10-25T09:14:02.771Z');
const T1 = new Date('2026-10-25T09:15:40.208Z');

function aTask(overrides: Partial<Task> = {}): Task {
  return {
    id: '1f0c9d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f',
    ownerId: OWNER,
    title: 'Checkout returns 500 on empty cart',
    description: 'Reproduced on staging after the Friday payment deploy.',
    status: 'open',
    priority: null,
    category: null,
    dueAt: null,
    completedAt: null,
    archivedAt: null,
    createdAt: T0,
    updatedAt: T1,
    ...overrides,
  };
}

describe('the task representation', () => {
  it('carries exactly the members the contract names', () => {
    const response = toTaskResponse(aTask());

    expect(Object.keys(response).sort()).toEqual([
      'archivedAt',
      'category',
      'completedAt',
      'createdAt',
      'description',
      'done',
      'dueAt',
      'id',
      'priority',
      'status',
      'title',
      'updatedAt',
    ]);
  });

  it('carries no member that could disclose the owner', () => {
    const response = toTaskResponse(aTask());

    expect(Object.keys(response)).not.toContain('ownerId');
    expect(JSON.stringify(response)).not.toContain(OWNER);
  });

  it('keeps a null priority and a null category null rather than omitting them', () => {
    const response = toTaskResponse(aTask({ priority: null, category: null }));

    expect(Object.keys(response)).toContain('priority');
    expect(Object.keys(response)).toContain('category');
    expect(response.priority).toBeNull();
    expect(response.category).toBeNull();
  });

  it('carries the description as a string even when the task has none', () => {
    const response = toTaskResponse(aTask({ description: '' }));

    expect(Object.keys(response)).toContain('description');
    expect(response.description).toBe('');
    expect(response.description).not.toBeNull();
  });

  it('serialises the two timestamps in ISO 8601', () => {
    const response = toTaskResponse(aTask());

    expect(response.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(response.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('carries the two timestamps of the task rather than the moment of the mapping', () => {
    const task = aTask({
      createdAt: new Date('2020-01-02T03:04:05.678Z'),
      updatedAt: new Date('2021-02-03T04:05:06.789Z'),
    });

    const response = toTaskResponse(task);

    expect(response.createdAt).toBe('2020-01-02T03:04:05.678Z');
    expect(response.updatedAt).toBe('2021-02-03T04:05:06.789Z');
  });

  it.each([...TASK_STATUSES])('carries the status %s unchanged', (status) => {
    const response = toTaskResponse(aTask({ status }));

    expect(response.status).toBe(status);
  });

  it.each([...TASK_PRIORITIES])('carries the priority %s unchanged', (priority) => {
    const response = toTaskResponse(aTask({ priority }));

    expect(response.priority).toBe(priority);
    expect(Object.keys(response)).toContain('priority');
  });

  it('carries a null priority as a present null', () => {
    const response = toTaskResponse(aTask({ priority: null }));

    expect(Object.keys(response)).toContain('priority');
    expect(response.priority).toBeNull();
  });

  it.each([...TASK_CATEGORIES])('carries the category %s unchanged', (category) => {
    const response = toTaskResponse(aTask({ category }));

    expect(response.category).toBe(category);
    expect(Object.keys(response)).toContain('category');
  });

  it('carries a null category as a present null', () => {
    const response = toTaskResponse(aTask({ category: null }));

    expect(Object.keys(response)).toContain('category');
    expect(response.category).toBeNull();
  });

  it('carries the title and the identifier of the task', () => {
    const task = aTask({ title: 'Original' });

    const response = toTaskResponse(task);

    expect(response.id).toBe(task.id);
    expect(response.title).toBe('Original');
  });
});

describe('the page envelope', () => {
  function aPage(overrides: Partial<TaskPage> = {}): TaskPage {
    return {
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
      totalPages: 0,
      ...overrides,
    };
  }

  it('carries exactly the five members the contract names', () => {
    const response = toTaskPageResponse(aPage());

    expect(Object.keys(response).sort()).toEqual(['items', 'page', 'pageSize', 'total', 'totalPages']);
  });

  it.each([
    [0, 0],
    [1, 1],
    [20, 1],
    [25, 2],
  ])('carries %i total pages for a total of %i at a page size of twenty', (total, totalPages) => {
    const response = toTaskPageResponse(aPage({ total, totalPages, pageSize: 20 }));

    expect(response.total).toBe(total);
    expect(response.totalPages).toBe(totalPages);
  });

  it('carries the page and the page size in force', () => {
    const response = toTaskPageResponse(aPage({ page: 3, pageSize: 50 }));

    expect(response.page).toBe(3);
    expect(response.pageSize).toBe(50);
  });

  it('renders every item through the task representation', () => {
    const response = toTaskPageResponse(aPage({ items: [aTask({ title: 'First' }), aTask({ title: 'Second' })] }));

    expect(response.items).toHaveLength(2);
    expect(response.items[0]).toEqual(toTaskResponse(aTask({ title: 'First' })));
    expect(response.items[1]).toEqual(toTaskResponse(aTask({ title: 'Second' })));
  });

  it('carries an empty item list when the page holds nothing', () => {
    const response = toTaskPageResponse(aPage({ total: 0, totalPages: 0 }));

    expect(response.items).toEqual([]);
  });
});
