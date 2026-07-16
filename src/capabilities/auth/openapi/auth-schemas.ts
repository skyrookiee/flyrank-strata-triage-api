import type { SchemaObject } from '@nestjs/swagger';
import { MAXIMUM_EMAIL_LENGTH } from '../accounts/email-address';
import { MINIMUM_PASSWORD_LENGTH } from '../accounts/registration-request';

export const registrationRequestSchema: SchemaObject = {
  type: 'object',
  required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email', maxLength: MAXIMUM_EMAIL_LENGTH, example: 'someone@example.com' },
    password: { type: 'string', format: 'password', minLength: MINIMUM_PASSWORD_LENGTH },
  },
};

export const loginRequestSchema: SchemaObject = {
  type: 'object',
  required: ['email', 'password'],
  properties: {
    email: { type: 'string', format: 'email', maxLength: MAXIMUM_EMAIL_LENGTH, example: 'someone@example.com' },
    password: { type: 'string', format: 'password', minLength: 1 },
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

export const sessionSchema: SchemaObject = {
  type: 'object',
  required: ['accessToken', 'tokenType', 'expiresIn', 'refreshToken', 'refreshTokenExpiresIn'],
  properties: {
    accessToken: { type: 'string', description: 'The credential every protected route is called with.' },
    tokenType: { type: 'string', example: 'Bearer' },
    expiresIn: { type: 'integer', example: 900, description: 'The lifetime of the access token, in seconds.' },
    refreshToken: { type: 'string', description: 'The credential that exchanges for a fresh access token.' },
    refreshTokenExpiresIn: {
      type: 'integer',
      example: 604800,
      description: 'The lifetime of the refresh token, in seconds.',
    },
  },
};

export const refreshRequestSchema: SchemaObject = {
  type: 'object',
  required: ['refreshToken'],
  properties: {
    refreshToken: { type: 'string', description: 'The refresh token the login endpoint issued.' },
  },
};
