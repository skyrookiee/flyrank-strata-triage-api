import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { EntityManager } from 'typeorm';
import type { TaskChange } from '../domain/task-rules';
import type { TaskCreation } from '../domain/create-task';
import { createTask } from '../domain/create-task';
import type { Task } from '../domain/task';
import { TASK_COLUMNS, toTask, toValues } from './task-mapping';
import type { TaskRow } from './task-mapping';
import { buildListingStatements, buildUpdateStatement } from './task-statements';
import type { TaskListing } from './task-statements';

export interface TaskPage {
  readonly items: readonly Task[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

@Injectable()
export class TaskRepository {
  constructor(private readonly dataSource: DataSource) {}

     
                                  
    
                                                                              
                                                                              
                                                                        
                                                          
    
                                                                                
                                                                             
                                         
     
  async insert(creation: TaskCreation, manager?: EntityManager): Promise<Task> {
    const task = createTask(creation);
    const values = toValues(task);
    const statement = `INSERT INTO tasks (owner_id, title, description, status, priority, category, due_at) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${TASK_COLUMNS}`;
    const parameters = [
      values.owner_id,
      values.title,
      values.description,
      values.status,
      values.priority,
      values.category,
      values.due_at,
    ];

    const rows =
      manager === undefined
        ? await this.dataSource.query<TaskRow[]>(statement, parameters)
        : await manager.query<TaskRow[]>(statement, parameters);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the inserted task');
    }

    return toTask(row);
  }

  async findById(ownerId: string, id: string): Promise<Task | null> {
    const rows = await this.dataSource.query<TaskRow[]>(
      `SELECT ${TASK_COLUMNS} FROM tasks WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    );
    const row = rows[0];

    return row === undefined ? null : toTask(row);
  }

  async list(ownerId: string, listing: TaskListing): Promise<TaskPage> {
    const statements = buildListingStatements(ownerId, listing);
    const [rows, counted] = await Promise.all([
      this.dataSource.query<TaskRow[]>(statements.page.sql, statements.page.parameters),
      this.dataSource.query<{ total: string }[]>(statements.count.sql, statements.count.parameters),
    ]);
    const total = Number(counted[0]?.total ?? 0);
    const pageSize = Math.max(1, listing.pageSize);

    return {
      items: rows.map(toTask),
      page: Math.max(1, listing.page),
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async update(
    ownerId: string,
    id: string,
    changes: readonly TaskChange[],
    manager?: EntityManager,
  ): Promise<Task | null> {
    const statement = buildUpdateStatement(id, ownerId, changes);
    const rows =
      manager === undefined
        ? await this.dataSource.query<TaskRow[]>(statement.sql, statement.parameters)
        : await manager.query<TaskRow[]>(statement.sql, statement.parameters);
    const row = rows[0];

    return row === undefined ? null : toTask(row);
  }

  async delete(ownerId: string, id: string): Promise<number> {
    const rows = await this.dataSource.query<{ affected: string }[]>(
      'WITH removed AS (DELETE FROM tasks WHERE id = $1 AND owner_id = $2 RETURNING id) SELECT count(*) AS affected FROM removed',
      [id, ownerId],
    );

    return Number(rows[0]?.affected ?? 0);
  }
}
