import { ApiQuery } from '@nestjs/swagger';
import type { ApiQueryOptions } from '@nestjs/swagger';

export interface QueryParameter {
  readonly name: string;
  readonly description: string;
  readonly type: 'string' | 'integer';
  readonly values?: readonly string[];
}

   
                                                                   
  
                                                                           
                                                                           
        
   
export function ApiQueryParameters(parameters: readonly QueryParameter[]): MethodDecorator {
  return (target, key, descriptor) => {
    for (const parameter of parameters) {
      ApiQuery(toApiQueryOptions(parameter))(target, key, descriptor);
    }

    return descriptor;
  };
}

function toApiQueryOptions(parameter: QueryParameter): ApiQueryOptions {
  const options: ApiQueryOptions = {
    name: parameter.name,
    required: false,
    description: parameter.description,
    type: parameter.type,
  };

  if (parameter.values !== undefined) {
    options.enum = [...parameter.values];
  }

  return options;
}
