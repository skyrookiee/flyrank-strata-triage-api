import { runReportSeed } from './report-dataset';

runReportSeed()
  .then((lines) => {
    for (const line of lines) {
      console.log(line);
    }
  })
  .catch((error: unknown) => {
    console.error(`strata: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
