export const REMATCH_SYSTEM_PROMPT = [
  'You are a senior backend engineer. You write correct, complete, runnable code.',
  'You answer with code and nothing else: no commentary, no explanation, no alternatives.',
].join(' ');

export const MIGRATION_BRIEF = `Build the PostgreSQL migration that holds a task-classification service's data, and answer with the complete SQL.

## What the service keeps

1. **Accounts.** An account has an id, an email address, a password hash and the moments it was created and last changed. The email address identifies the account and no two accounts may share one, whatever its capitalisation.
2. **Tasks.** A task has an id, the account that owns it, a title, a description, a status, a priority, a category and the moments it was created and last changed. The title may not be blank. The status is one of open, in_progress, done. The priority is one of low, medium, high, and is not known until the task has been classified. The category is one of bug, feature, chore, research, other, and is not known until the task has been classified. When the account is deleted the tasks go with it.
3. **Classifications.** Each attempt to classify a task is kept: the task it was made for, whether it succeeded, repaired or failed, the category, the priority, the confidence between 0 and 1, the reason, the labels that were suggested, the reason it failed, the model, the version of the prompt, the tokens it cost, how long it took, how many times it had to be repaired, and the moment it was made. A failed attempt carries a reason for the failure and carries no category, no priority, no confidence and no reason; a successful one carries all four and carries no failure reason. When the task is deleted the attempts go with it.
4. **Workflows.** A workflow has an id, the account that owns it, a name, a graph, and the moments it was created and last changed. The name may not be blank. When the account is deleted the workflows go with it.
5. **Workflow runs.** A run has an id, the account that owns it, the workflow it runs, the task it runs on, its state, when it started and when it finished. The state is one of running, completed, failed.
6. **Workflow run steps.** A step has an id, the run it belongs to, its position in the run, the node of the graph it stands for, the answer it gave, its outcome, the reason it failed, how long it took and how many attempts it took. The position is unique within the run. The answer is yes or no, or nothing at all. The outcome is completed or failed.
7. **Reports.** A report has an id, the account it belongs to, its kind, the day it covers, whether it was forced, where its file was written, how many bytes it has, whether it is pending or ready, and the moment it was created. The kind is usage. The state is pending or ready. An account has one report of a kind for a day, unless the report was forced.
8. **Background jobs.** A job has an id, the account it belongs to, its name, its payload, its state, how many attempts it has taken, how many it may take, when it becomes available, who holds it and until when, its result and the reason it failed, and the moments it was created, started and completed. The name is report. The state is pending, running, done or failed. A job that is done carries a result and carries no failure reason; a job that has failed carries a failure reason and carries no result. The attempts never exceed the attempts allowed.
9. **Background job steps.** A step has an id, the job it belongs to, its position in the job, its name, its state, its output, the reason it failed, and the moments it started and finished. The position is unique within the job. The state is running, done or failed. A step that is done carries an output; a step that has failed carries a reason.
10. **Job schedules.** A schedule has an id, the account it belongs to, its name, how many minutes pass between two fires, when it fires next, and the moment it was created. The name is report. An account has one schedule of a name.
11. **Job schedule fires.** A fire has an id, the schedule it came from, the job it made, when it was due, when it happened, and whether it was late.

## How it is written

- PostgreSQL. One file of plain SQL, with no placeholders and no ORM notation.
- The file is applied to an empty database in one go, so it must create every type, table, constraint and index it needs.
- Use the uuid type for an identifier, timestamptz for a moment, and an enumeration type for a closed set of values.
- The account is the owner of the tasks, the workflows, the workflow runs, the reports, the background jobs and the job schedules. Deleting an account removes what it owns.

## What to answer with

Answer with the complete SQL in one sql code block and nothing else.`;

export const STACK_BRIEF = `Write the container that runs this service, and answer with the complete Dockerfile.

## The project

- A Node.js 22 application, written in TypeScript, built with npm. The build context is the project root.
- The context holds package.json, package-lock.json, tsconfig.json, tsconfig.build.json, src/, tools/, prompts/ and docker/.
- The application is built with: npm run build. The build writes the compiled application to dist/.
- The application starts with: node dist/main.js
- The application reads its whole configuration from the environment. It needs APP_PORT, DATABASE_HOST, DATABASE_PORT, DATABASE_NAME, DATABASE_USER, DATABASE_PASSWORD, JWT_SECRET and the AI_* and OPENAI_* variables.
- The application applies its own database migrations when it starts. There is a migration runner at dist/migration-run.js.
- The application answers GET /api/v1/health/ready when it is ready to serve.

## The rule

- One container holds the application and the PostgreSQL server. There is no second container and no companion database service.
- The container starts the database, waits for it, applies the migrations and then starts the application. Both run in the same container.
- The database's data lives in a directory that a volume can be mounted on, so that the data survives the container.
- The container answers on APP_PORT.
- The image does not need to run as root.

## What to answer with

Answer with the complete Dockerfile in one dockerfile code block and nothing else. The file must be complete: the base image, the build, the database, the entrypoint and the command.`;

export const REMATCH_BRIEF = `Build a task-classification API and answer with the complete source of ONE file called server.js.

## How it runs

- Node.js, standard library only. No npm packages, no framework, no build step.
- Start an HTTP server on the port in the PORT environment variable, or 3000 if it is not set.
- It must start with: node server.js
- Store everything in memory. There is no database.
- Answer every request with JSON, except a 204, which has no body.
- Every response carries a request identifier in the X-Request-Id header.

## The routes

All paths are prefixed with /api/v1.

1. POST /api/v1/auth/register — body {"email":"a@b.com","password":"a-long-enough-password"}. Answer 201 with {"id":"<uuid>","email":"<email>","createdAt":"<iso timestamp>"}. Answer 409 with the error envelope and the code email_already_registered when that email is already registered. Answer 400 with the error envelope and the code validation_failed when the email is missing, is not an email, or the password is shorter than 12 characters.
2. POST /api/v1/auth/login — body {"email":"a@b.com","password":"..."}. Answer 200 with {"accessToken":"<token>","tokenType":"Bearer","expiresIn":<seconds>}. Answer 401 with the error envelope and the code invalid_credentials when the credentials do not match.
3. GET /api/v1/tasks — answer 200 with {"items":[...],"page":<number>,"pageSize":<number>,"total":<number>,"totalPages":<number>}. Each item is a task. Support ?page= and ?pageSize=, and answer 400 with validation_failed when a parameter is not a number or is out of range.
4. POST /api/v1/tasks — body {"title":"...","description":"..."}. Answer 201 with the task. Answer 400 with the error envelope and the code validation_failed when the title is missing.
5. GET /api/v1/tasks/{id} — answer 200 with the task. Answer 404 with the error envelope and the code task_not_found when no task has that id.
6. PATCH /api/v1/tasks/{id} — body with any of "title" and "description". Answer 200 with the task. Answer 404 with the code task_not_found when no task has that id.
7. DELETE /api/v1/tasks/{id} — answer 204 with no body. Answer 404 with the code task_not_found when no task has that id.
8. POST /api/v1/tasks/{id}/classify — answer 200 with {"classification":{"id":"<uuid>","category":<category>,"priority":<priority>,"confidence":<number between 0 and 1>,"reason":"<one sentence>","suggestedLabels":["..."],"status":"success","failureReason":null,"model":"rematch-v1","promptVersion":"rematch-v1","inputTokens":<number>,"outputTokens":<number>,"durationMs":<number>,"repairCount":0,"createdAt":"<iso timestamp>"},"task":<the task>}. The classification is computed in the file itself; no model is called.

## The task

{"id":"<uuid>","title":"...","description":"...","status":"open","priority":null,"category":null,"createdAt":"<iso timestamp>","updatedAt":"<iso timestamp>"}

- It carries exactly these eight members. Every one of them is always present.
- status is one of: open, in_progress, done.
- priority is one of: low, medium, high. It is null until a task has been classified.
- category is one of: bug, feature, chore, research, other. It is null until a task has been classified.
- A task that has just been created has status open and a null priority and a null category.
- A task that has been classified has the priority and the category the classification gave it.

## The credential

- Every route except register and login needs a credential: the header "Authorization: Bearer <accessToken>".
- A request without a valid credential is answered 401 with the error envelope and the code unauthorized.
- A task belongs to the account that created it. An account reading a task that belongs to another account is answered 404 with the code task_not_found, not 403.

## The error envelope

Every failure is answered with the same shape, and it carries exactly these seven members:

{"statusCode":<the http status>,"code":"<a stable code>","message":"<what went wrong>","details":null,"path":"<the request path>","timestamp":"<iso timestamp>","requestId":"<the request identifier>"}

- details is null when there is nothing to name, and otherwise an array of {"field":"...","message":"..."}, one for each thing that was wrong with the request.
- The codes are: validation_failed for 400, unauthorized for 401, invalid_credentials for 401, task_not_found for 404, email_already_registered for 409.

## What to answer with

Answer with the complete contents of server.js in one javascript code block and nothing else. The file must be complete: every route above, the credential check, the error envelope, the three value sets, and the listen call.`;
