export const DEFAULT_REPORT_DATASET_SIZE = 120;

export const MAXIMUM_REPORT_DATASET_SIZE = 50_000;

   
                                                    
  
                                                                             
                                                                            
                                                                     
   
export function readReportTaskCount(argv: readonly string[]): number {
  const index = argv.indexOf('--tasks');

  if (index === -1) {
    return DEFAULT_REPORT_DATASET_SIZE;
  }

  const value = argv[index + 1];

  if (value === undefined) {
    throw new Error('--tasks needs a count');
  }

  const count = Number(value);

  if (!Number.isInteger(count) || count < 1 || count > MAXIMUM_REPORT_DATASET_SIZE) {
    throw new Error(`--tasks must be a whole number from 1 to ${MAXIMUM_REPORT_DATASET_SIZE}`);
  }

  return count;
}
