import type { SchemaObject } from '@nestjs/swagger';
import { checkDescription, checkTitle } from '../../src/capabilities/task-management/domain/task-rules';
import { checkWorkflowName } from '../../src/capabilities/task-management/domain/workflow-rules';

export interface PublishedLimit {
  readonly schema: SchemaObject;
  readonly member: string;
  readonly ofItems?: boolean;
  readonly kind: 'minLength' | 'maxLength' | 'minItems' | 'maxItems' | 'minProperties';
  readonly accepts: (size: number) => boolean;
}

export const aText = (size: number): string => 'x'.repeat(Math.max(size, 0));

export const aTitle = (size: number): boolean => checkTitle(aText(size)).problem === null;

export const aDescription = (size: number): boolean => checkDescription(aText(size)).problem === null;

export const aName = (size: number): boolean => checkWorkflowName(aText(size)).problem === null;

export function publishedLimit(limit: PublishedLimit): number | undefined {
  if (limit.member === '') {
    return limit.schema[limit.kind];
  }

  const property = limit.schema.properties?.[limit.member];

  if (property === undefined || '$ref' in property) {
    return undefined;
  }

  if (limit.ofItems !== true) {
    return property[limit.kind];
  }

  const items = property.items;

  if (items === undefined || '$ref' in items) {
    return undefined;
  }

  return items[limit.kind];
}

export function differences(limits: readonly PublishedLimit[]): string[] {
  const found: string[] = [];

  for (const limit of limits) {
    const stated = publishedLimit(limit);

    if (stated === undefined) {
      found.push(`the document states no ${limit.kind} for ${limit.member}`);
      continue;
    }

    const beyond = limit.kind.startsWith('max') ? stated + 1 : stated - 1;

    if (!limit.accepts(stated)) {
      found.push(`the document states ${stated} for ${limit.member}, and the domain refuses that size`);
    }

    if (limit.accepts(beyond)) {
      found.push(`the document states ${stated} for ${limit.member}, and the domain accepts ${beyond}`);
    }
  }

  return found;
}
