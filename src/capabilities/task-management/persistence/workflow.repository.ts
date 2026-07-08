import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { Workflow } from '../domain/workflow';
import type { WorkflowGraph } from '../domain/workflow-graph';
import type { WorkflowListing } from '../workflow-request';
import { WORKFLOW_COLUMNS, toWorkflow } from './workflow-mapping';
import type { WorkflowRow } from './workflow-mapping';

export interface WorkflowPage {
  readonly items: readonly Workflow[];
  readonly page: number;
  readonly pageSize: number;
  readonly total: number;
  readonly totalPages: number;
}

@Injectable()
export class WorkflowRepository {
  constructor(private readonly dataSource: DataSource) {}

  async insert(ownerId: string, name: string, graph: WorkflowGraph): Promise<Workflow> {
    const statement = `INSERT INTO workflows (owner_id, name, graph) VALUES ($1, $2, $3) RETURNING ${WORKFLOW_COLUMNS}`;
    const parameters = [ownerId, name, JSON.stringify(graph)];

    const rows = await this.dataSource.query<WorkflowRow[]>(statement, parameters);
    const row = rows[0];

    if (row === undefined) {
      throw new Error('the database returned no row for the inserted workflow');
    }

    return toWorkflow(row);
  }

  async findById(ownerId: string, id: string): Promise<Workflow | null> {
    const rows = await this.dataSource.query<WorkflowRow[]>(
      `SELECT ${WORKFLOW_COLUMNS} FROM workflows WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    );
    const row = rows[0];

    return row === undefined ? null : toWorkflow(row);
  }

  async list(ownerId: string, listing: WorkflowListing): Promise<WorkflowPage> {
    const pageSize = Math.max(1, listing.pageSize);
    const offset = (Math.max(1, listing.page) - 1) * pageSize;

    const [rows, counted] = await Promise.all([
      this.dataSource.query<WorkflowRow[]>(
        `SELECT ${WORKFLOW_COLUMNS} FROM workflows WHERE owner_id = $1 ORDER BY created_at DESC, id LIMIT $2 OFFSET $3`,
        [ownerId, pageSize, offset],
      ),
      this.dataSource.query<{ total: string }[]>('SELECT count(*) AS total FROM workflows WHERE owner_id = $1', [
        ownerId,
      ]),
    ]);
    const total = Number(counted[0]?.total ?? 0);

    return {
      items: rows.map(toWorkflow),
      page: Math.max(1, listing.page),
      pageSize,
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  }

  async replace(ownerId: string, id: string, name: string, graph: WorkflowGraph): Promise<Workflow | null> {
    const statement = `WITH replaced AS (UPDATE workflows SET name = $1, graph = $2, updated_at = GREATEST(now(), updated_at + INTERVAL '1 millisecond') WHERE id = $3 AND owner_id = $4 RETURNING ${WORKFLOW_COLUMNS}) SELECT * FROM replaced`;
    const parameters = [name, JSON.stringify(graph), id, ownerId];

    const rows = await this.dataSource.query<WorkflowRow[]>(statement, parameters);
    const row = rows[0];

    return row === undefined ? null : toWorkflow(row);
  }
}
