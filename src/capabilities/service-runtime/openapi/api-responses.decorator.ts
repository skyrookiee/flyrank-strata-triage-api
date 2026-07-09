import { ApiResponse } from '@nestjs/swagger';
import type { ApiResponseOptions } from '@nestjs/swagger';

export function ApiResponses(options: readonly ApiResponseOptions[]): MethodDecorator {
  return (target, key, descriptor) => {
    for (const option of options) {
      ApiResponse(option)(target, key, descriptor);
    }

    return descriptor;
  };
}
