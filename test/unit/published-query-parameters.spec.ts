import { USAGE_LISTING_PARAMETERS } from '../../src/capabilities/ai-triage/openapi/query-parameters';
import type { QueryParameter } from '../../src/capabilities/service-runtime/openapi/api-query.decorator';
import { USAGE_WINDOW_PARAMETERS } from '../../src/capabilities/ai-triage/usage/usage-window';
import { JOB_LISTING_PARAMETERS as PUBLISHED_JOB_PARAMETERS } from '../../src/capabilities/task-management/openapi/query-parameters';
import {
  REPORT_LISTING_PARAMETERS as PUBLISHED_REPORT_PARAMETERS,
  TASK_LISTING_PARAMETERS as PUBLISHED_TASK_PARAMETERS,
  WORKFLOW_LISTING_PARAMETERS as PUBLISHED_WORKFLOW_PARAMETERS,
} from '../../src/capabilities/task-management/openapi/query-parameters';
import { JOB_LISTING_PARAMETERS } from '../../src/capabilities/task-management/jobs/job-listing';
import { REPORT_LISTING_PARAMETERS } from '../../src/capabilities/task-management/reporting/report-listing';
import { LISTING_PARAMETERS } from '../../src/capabilities/task-management/task-request';
import { WORKFLOW_LISTING_PARAMETERS } from '../../src/capabilities/task-management/workflow-request';

interface PublishedListing {
  readonly name: string;
  readonly published: readonly QueryParameter[];
  readonly accepted: readonly string[];
}

const PUBLISHED: readonly PublishedListing[] = [
  {
    name: 'the tasks',
    published: PUBLISHED_TASK_PARAMETERS,
    accepted: LISTING_PARAMETERS,
  },
  {
    name: 'the workflows',
    published: PUBLISHED_WORKFLOW_PARAMETERS,
    accepted: WORKFLOW_LISTING_PARAMETERS,
  },
  {
    name: 'the reports',
    published: PUBLISHED_REPORT_PARAMETERS,
    accepted: REPORT_LISTING_PARAMETERS,
  },
  {
    name: 'the work',
    published: PUBLISHED_JOB_PARAMETERS,
    accepted: JOB_LISTING_PARAMETERS,
  },
  {
    name: 'the usage',
    published: USAGE_LISTING_PARAMETERS,
    accepted: USAGE_WINDOW_PARAMETERS,
  },
];

describe('the published parameters name the parameters the request accepts', () => {
  it('names the parameters every request accepts', () => {
    const differences: string[] = [];

    for (const listing of PUBLISHED) {
      const named = listing.published.map((parameter) => parameter.name).sort();
      const accepted = [...listing.accepted].sort();

      for (const parameter of named) {
        if (!accepted.includes(parameter)) {
          differences.push(
            `the published parameters of ${listing.name} name ${parameter}, and the request does not accept it`,
          );
        }
      }

      for (const parameter of accepted) {
        if (!named.includes(parameter)) {
          differences.push(
            `the request of ${listing.name} accepts ${parameter}, and the published parameters do not name it`,
          );
        }
      }
    }

    expect(differences).toEqual([]);
  });

  it('tells the caller what every parameter is for', () => {
    const silent: string[] = [];

    for (const listing of PUBLISHED) {
      for (const parameter of listing.published) {
        if (parameter.description.trim().length === 0) {
          silent.push(`${listing.name}: ${parameter.name}`);
        }
      }
    }

    expect(silent).toEqual([]);
  });
});
