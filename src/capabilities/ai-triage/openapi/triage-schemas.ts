import type { SchemaObject } from '@nestjs/swagger';

export const usageTotalsSchema: SchemaObject = {
  type: 'object',
  required: [
    'attempts',
    'succeeded',
    'repaired',
    'failed',
    'inputTokens',
    'outputTokens',
    'avgDurationMs',
    'p95DurationMs',
    'repairRate',
    'inputTokensPerThousand',
    'outputTokensPerThousand',
    'totalTokensPerThousand',
  ],
  properties: {
    attempts: { type: 'integer' },
    succeeded: { type: 'integer' },
    repaired: { type: 'integer' },
    failed: { type: 'integer' },
    inputTokens: { type: 'integer' },
    outputTokens: { type: 'integer' },
    avgDurationMs: { type: 'number' },
    p95DurationMs: { type: 'number' },
    repairRate: { type: 'number' },
    inputTokensPerThousand: { type: 'integer' },
    outputTokensPerThousand: { type: 'integer' },
    totalTokensPerThousand: { type: 'integer' },
  },
};

export const usageSchema: SchemaObject = {
  type: 'object',
  required: ['totals', 'period'],
  properties: {
    totals: usageTotalsSchema,
    period: {
      type: 'object',
      required: ['from', 'to'],
      properties: {
        from: { type: 'string', format: 'date-time' },
        to: { type: 'string', format: 'date-time' },
      },
    },
  },
};
