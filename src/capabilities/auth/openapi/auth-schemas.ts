import type { SchemaObject } from '@nestjs/swagger';

export const registrationRequestSchema: SchemaObject = {
  type: 'object',
  required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email', example: 'someone@example.com' },
    password: { type: 'string', format: 'password', minLength: 12 },
  },
};

export const loginRequestSchema: SchemaObject = {
  type: 'object',
  required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email', example: 'someone@example.com' },
    password: { type: 'string', format: 'password' },
  },
};

export const accountSchema: SchemaObject = {
  type: 'object',
  required: ['id', 'email', 'createdAt'],
  properties: {
    id: { type: 'string', example: '4f2c9a10-6c1b-4a6e-9f1d-2b7c5d8e4a31' },
    email: { type: 'string', format: 'email', example: 'someone@example.com' },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

export const tokenSchema: SchemaObject = {
  type: 'object',
  required: ['accessToken', 'tokenType', 'expiresIn'],
  properties: {
    accessToken: { type: 'string', description: 'The credential every protected route is called with.' },
    tokenType: { type: 'string', example: 'Bearer' },
    expiresIn: { type: 'integer', example: 3600, description: 'The lifetime of the token, in seconds.' },
  },
};
