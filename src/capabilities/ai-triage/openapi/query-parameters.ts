import type { QueryParameter } from '../../service-runtime/openapi/api-query.decorator';

export const USAGE_LISTING_PARAMETERS: readonly QueryParameter[] = [
  {
    name: 'from',
    description: 'The moment the period begins. The period is the thirty days before it when it is not named.',
    type: 'string',
  },
  {
    name: 'to',
    description: 'The moment the period ends. The period is the thirty days before now when it is not named.',
    type: 'string',
  },
];
