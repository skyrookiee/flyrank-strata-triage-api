import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, SERVICE_NAME, SERVICE_VERSION } from '../service-identity';

export const DOCUMENTATION_PATH = 'docs';

export const DOCUMENT_URL = `${DOCUMENTATION_PATH}/openapi.json`;

export const BEARER_SCHEME = 'bearer';

export function serveOpenApiDocument(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle(SERVICE_NAME)
    .setDescription(
      'The contract of the service, described by the code that implements it. Every path below is a route the application answers; the token is presented as a bearer credential.',
    )
    .setVersion(SERVICE_VERSION)
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'The token the login endpoint issues.',
      },
      BEARER_SCHEME,
    )
    .build();

  const document = SwaggerModule.createDocument(app, config);

  SwaggerModule.setup(DOCUMENTATION_PATH, app, document, {
    raw: ['json'],
    jsonDocumentUrl: DOCUMENT_URL,
    swaggerOptions: { persistAuthorization: true, displayRequestDuration: true },
  });
}

export const DOCUMENTED_PREFIX = API_PREFIX;
