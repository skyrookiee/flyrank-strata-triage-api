export type Credential = 'none' | 'first' | 'second';

export interface ScenarioStep {
  readonly name: string;
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  readonly credential?: Credential;
  readonly taskIdFrom?: 'created';
  readonly logsInAs?: Exclude<Credential, 'none'>;
}

   
                
  
                                                                               
                                                                             
         
  
                                                                                
                                                                               
                                                                                
                                                                             
   
export const SCENARIO: readonly ScenarioStep[] = [
  {
    name: 'register the first account',
    method: 'POST',
    path: '/api/v1/auth/register',
    body: { email: 'first-{run}@example.com', password: 'a-long-enough-password' },
  },
  {
    name: 'register the second account',
    method: 'POST',
    path: '/api/v1/auth/register',
    body: { email: 'second-{run}@example.com', password: 'a-long-enough-password' },
  },
  {
    name: 'register the same address again',
    method: 'POST',
    path: '/api/v1/auth/register',
    body: { email: 'first-{run}@example.com', password: 'a-long-enough-password' },
  },
  {
    name: 'register without a password',
    method: 'POST',
    path: '/api/v1/auth/register',
    body: { email: 'third-{run}@example.com' },
  },
  {
    name: 'log in as the first account',
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'first-{run}@example.com', password: 'a-long-enough-password' },
    logsInAs: 'first',
  },
  {
    name: 'log in as the second account',
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'second-{run}@example.com', password: 'a-long-enough-password' },
    logsInAs: 'second',
  },
  {
    name: 'log in with the wrong password',
    method: 'POST',
    path: '/api/v1/auth/login',
    body: { email: 'first-{run}@example.com', password: 'not-the-password' },
  },
  {
    name: 'create a task without a credential',
    method: 'POST',
    path: '/api/v1/tasks',
    body: { title: 'Checkout returns 500', description: 'The cart totals are null.' },
  },
  {
    name: 'create a task',
    method: 'POST',
    path: '/api/v1/tasks',
    body: { title: 'Checkout returns 500', description: 'The cart totals are null.' },
    credential: 'first',
  },
  {
    name: 'create a task without a title',
    method: 'POST',
    path: '/api/v1/tasks',
    body: { description: 'The cart totals are null.' },
    credential: 'first',
  },
  {
    name: 'list the tasks',
    method: 'GET',
    path: '/api/v1/tasks',
    credential: 'first',
  },
  {
    name: "read another account's task",
    method: 'GET',
    path: '/api/v1/tasks/{id}',
    credential: 'second',
    taskIdFrom: 'created',
  },
  {
    name: 'read the task',
    method: 'GET',
    path: '/api/v1/tasks/{id}',
    credential: 'first',
    taskIdFrom: 'created',
  },
  {
    name: 'delete the task',
    method: 'DELETE',
    path: '/api/v1/tasks/{id}',
    credential: 'first',
    taskIdFrom: 'created',
  },
  {
    name: 'read the deleted task',
    method: 'GET',
    path: '/api/v1/tasks/{id}',
    credential: 'first',
    taskIdFrom: 'created',
  },
];
