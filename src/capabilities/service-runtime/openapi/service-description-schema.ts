import type { SchemaObject } from '@nestjs/swagger';

export const serviceDescriptionSchema: SchemaObject = {
  type: 'object',
  required: ['name', 'version', 'documentation', 'routeGroups'],
  properties: {
    name: { type: 'string', example: 'Strata API' },
    version: { type: 'string', example: '1.0.0' },
    documentation: { type: 'string', example: 'docs/openapi.json' },
    routeGroups: {
      type: 'object',
      additionalProperties: { type: 'array', items: { type: 'string' } },
      example: {
        public: ['GET /api/v1', 'GET /api/v1/health'],
        tasks: ['GET /api/v1/tasks', 'POST /api/v1/tasks'],
      },
    },
  },
};
