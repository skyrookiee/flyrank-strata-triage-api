import { applyTestEnvironment } from './example-environment';

   
                                                      
  
                                                                             
                                                                               
                                                                              
                                                                           
                                                                                
                                                         
   
const OPERATOR_VARIABLES = [
  'OPENAI_BASE_URL',
  'OPENAI_API_KEY',
  'OPENAI_MODEL',
  'OPENAI_REASONING_EFFORT',
  'AI_ENABLED',
] as const;

export function applyLiveEnvironment(): void {
  const operatorValues = new Map<string, string | undefined>();

  for (const name of OPERATOR_VARIABLES) {
    operatorValues.set(name, process.env[name]);
  }

  applyTestEnvironment();

  for (const name of OPERATOR_VARIABLES) {
    const value = operatorValues.get(name);

    if (value === undefined) {
      delete process.env[name];
      continue;
    }

    process.env[name] = value;
  }
}
