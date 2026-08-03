                                                                              
                                     
                                                                              
  
                                                                            
                                                                              
                                                                              
                                                                          
                                                                               
                                                                               
                    
  
                                                                                
                                                           
  
                                                                                
                                                                            

\set ON_ERROR_STOP on
\set owner '00000000-0000-4000-8000-000000000001'

BEGIN;

                                                                              
                                                                             
                                                                     
INSERT INTO users (id, email, password_hash)
SELECT ('00000000-0000-4000-8000-' || lpad(g::text, 12, '0'))::uuid,
       'explain-owner-' || g || '@example.com',
       'x'
FROM generate_series(1, 20) AS g;

INSERT INTO tasks (
    owner_id, title, description, status, priority, category,
    due_at, completed_at, archived_at, created_at, updated_at
)
SELECT u.id,
       'A task ' || g || ' for ' || u.email,
       'A synthetic task used by the query-plan script; the transaction is rolled back.',
       (CASE WHEN g % 7 = 0 THEN 'done' WHEN g % 5 = 0 THEN 'in_progress' ELSE 'open' END)::task_status,
       (ARRAY['low', 'medium', 'high'])[1 + (g % 3)]::task_priority,
       (ARRAY['bug', 'feature', 'chore', 'research', 'other'])[1 + (g % 5)]::task_category,
       CASE WHEN g % 4 = 0 THEN now() - interval '2 days' ELSE NULL END,
       CASE
         WHEN g % 7 = 0 THEN LEAST(now(), now() - ((g % 365) * interval '1 day') + interval '1 hour')
         ELSE NULL
       END,
       CASE WHEN g % 37 = 0 THEN now() ELSE NULL END,
       now() - ((g % 365) * interval '1 day') - ((g % 24) * interval '1 hour'),
       now()
FROM users u
CROSS JOIN generate_series(1, 5000) AS g
WHERE u.id::text LIKE '00000000-0000-4000-8000-%';

INSERT INTO ai_classifications (
    task_id, status, category, priority, confidence, reason,
    suggested_labels, model, prompt_version, input_tokens, output_tokens,
    duration_ms, created_at
)
SELECT t.id,
       'success',
       t.category,
       t.priority,
       0.9,
       'A synthetic classification used by the query-plan script.',
       ARRAY['explain'],
       'explain-model',
       'explain.v1',
       900,
       60,
       250,
       t.created_at + interval '5 minutes'
FROM tasks t
JOIN users u ON u.id = t.owner_id
WHERE u.id::text LIKE '00000000-0000-4000-8000-%';

INSERT INTO background_jobs (
    owner_id, name, payload, state, attempts, max_attempts, available_at,
    result, completed_at, lease_owner, lease_expires_at, created_at
)
SELECT :'owner'::uuid,
       'report',
       '{"kind":"usage","force":false}'::jsonb,
       CASE WHEN g <= 400 THEN 'pending' WHEN g <= 600 THEN 'running' ELSE 'done' END,
       CASE WHEN g <= 400 THEN 0 WHEN g <= 500 THEN 0 WHEN g <= 600 THEN 3 ELSE 1 END,
       3,
       now() - interval '1 minute',
       CASE WHEN g > 600 THEN '{"reportId":"00000000-0000-4000-8000-000000000001"}'::jsonb ELSE NULL END,
       CASE WHEN g > 600 THEN now() ELSE NULL END,
       CASE WHEN g BETWEEN 401 AND 600 THEN 'old-worker' ELSE NULL END,
       CASE WHEN g BETWEEN 401 AND 600 THEN now() - interval '1 hour' ELSE NULL END,
       now() - interval '1 hour'
FROM generate_series(1, 20000) AS g;

WITH schedule_owners AS (
    INSERT INTO users (email, password_hash)
    SELECT 'explain-schedule-' || g || '@example.com', 'x'
    FROM generate_series(1, 20000) AS g
    RETURNING id
)
INSERT INTO job_schedules (owner_id, name, interval_minutes, next_fire_at)
SELECT id, 'report', 60, now() - interval '1 minute'
FROM schedule_owners;

ANALYZE users;
ANALYZE tasks;
ANALYZE ai_classifications;
ANALYZE background_jobs;
ANALYZE job_schedules;

                                                                              
                                                     
                                                                              
\echo '== task list: one page of one owner =='
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT id, owner_id, title, description, status, priority, category,
       due_at, completed_at, archived_at, created_at, updated_at
FROM tasks
WHERE owner_id = :'owner'::uuid AND archived_at IS NULL
ORDER BY created_at DESC, id
LIMIT 20 OFFSET 0;

\echo '== task list: the count beside the page =='
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT count(*) AS total
FROM tasks
WHERE owner_id = :'owner'::uuid AND archived_at IS NULL;

                                                                              
                                                                            
                                                                          
                                                                              
\echo '== report aggregate: thirty days =='
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
WITH owner AS (
  SELECT email FROM users WHERE id = :'owner'::uuid
),
scoped AS (
  SELECT a.status, a.category, a.input_tokens, a.output_tokens, a.duration_ms, a.created_at
  FROM ai_classifications a
  JOIN tasks t ON t.id = a.task_id
  WHERE t.owner_id = :'owner'::uuid
    AND a.created_at >= now() - interval '30 days'
    AND a.created_at < now()
),
totals AS (
  SELECT count(*)::int AS attempts,
  count(*) FILTER (WHERE status = 'success')::int AS succeeded,
  count(*) FILTER (WHERE status = 'repaired')::int AS repaired,
  count(*) FILTER (WHERE status = 'failed')::int AS failed,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens,
  coalesce(round(avg(duration_ms)), 0)::int AS avg_duration_ms,
  coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::int AS p95_duration_ms
  FROM scoped
),
previous_scoped AS (
  SELECT a.status, a.input_tokens, a.output_tokens, a.duration_ms
  FROM ai_classifications a
  JOIN tasks t ON t.id = a.task_id
  WHERE t.owner_id = :'owner'::uuid
    AND a.created_at >= now() - interval '60 days'
    AND a.created_at < now() - interval '30 days'
),
previous_totals AS (
  SELECT count(*)::int AS attempts,
  count(*) FILTER (WHERE status = 'success')::int AS succeeded,
  count(*) FILTER (WHERE status = 'repaired')::int AS repaired,
  count(*) FILTER (WHERE status = 'failed')::int AS failed,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens,
  coalesce(round(avg(duration_ms)), 0)::int AS avg_duration_ms,
  coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY duration_ms), 0)::int AS p95_duration_ms
  FROM previous_scoped
),
days AS (
  SELECT date_trunc('day', created_at AT TIME ZONE 'UTC')::date AS day,
  count(*)::int AS attempts,
  count(*) FILTER (WHERE status IN ('success', 'repaired'))::int AS answered,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens
  FROM scoped
  GROUP BY 1
),
categories AS (
  SELECT coalesce(category::text, 'uncategorised') AS category,
  count(*)::int AS attempts,
  coalesce(sum(input_tokens), 0)::int AS input_tokens,
  coalesce(sum(output_tokens), 0)::int AS output_tokens
  FROM scoped
  GROUP BY 1
  ORDER BY attempts DESC, category
  LIMIT 5
),
entries AS (
  SELECT a.id, a.status, a.category, a.model, a.created_at, a.input_tokens, a.output_tokens, a.duration_ms
  FROM ai_classifications a
  JOIN tasks t ON t.id = a.task_id
  WHERE t.owner_id = :'owner'::uuid
    AND a.created_at >= now() - interval '30 days'
    AND a.created_at < now()
  ORDER BY a.created_at DESC, a.id DESC
  LIMIT 200
),
tasks_of_the_period AS (
  SELECT count(*)::int AS tasks,
  count(*) FILTER (WHERE status = 'open')::int AS open_tasks,
  count(*) FILTER (WHERE status = 'in_progress')::int AS tasks_in_progress,
  count(*) FILTER (WHERE status IN ('open', 'in_progress') AND archived_at IS NULL)::int AS in_hand_tasks,
  count(*) FILTER (WHERE status = 'done')::int AS tasks_done,
  count(*) FILTER (WHERE priority = 'high')::int AS high_priority,
  count(*) FILTER (WHERE category IS NOT NULL)::int AS classified_tasks,
  count(*) FILTER (WHERE due_at IS NOT NULL)::int AS tasks_with_a_due_date,
  count(*) FILTER (WHERE due_at IS NOT NULL AND due_at < now() AND status <> 'done')::int AS overdue_tasks,
  count(*) FILTER (WHERE archived_at IS NOT NULL)::int AS archived_tasks
  FROM tasks
  WHERE owner_id = :'owner'::uuid
    AND created_at >= now() - interval '30 days'
    AND created_at < now()
),
late_tasks AS (
  SELECT title, due_at,
    (EXTRACT(EPOCH FROM (now() - due_at)) * 1000)::bigint AS late_by_ms
  FROM tasks
  WHERE owner_id = :'owner'::uuid
    AND created_at >= now() - interval '30 days'
    AND created_at < now()
    AND due_at IS NOT NULL AND due_at < now() AND status <> 'done'
  ORDER BY due_at ASC
  LIMIT 5
),
tasks_by_day AS (
  SELECT date_trunc('day', created_at AT TIME ZONE 'UTC')::date AS day,
    count(*)::int AS tasks
  FROM tasks
  WHERE owner_id = :'owner'::uuid
    AND created_at >= now() - interval '30 days'
    AND created_at < now()
  GROUP BY 1
  ORDER BY day
),
tasks_finished_in_the_period AS (
  SELECT count(*)::int AS tasks_finished
  FROM tasks
  WHERE owner_id = :'owner'::uuid
    AND completed_at >= now() - interval '30 days'
    AND completed_at < now()
),
runs_of_the_period AS (
  SELECT count(*)::int AS runs,
  count(*) FILTER (WHERE state = 'completed')::int AS completed_runs,
  count(*) FILTER (WHERE state = 'failed')::int AS failed_runs,
  count(*) FILTER (WHERE state = 'running')::int AS running_runs,
  coalesce(round(avg(EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000)), 0)::int AS avg_run_ms,
  coalesce(percentile_disc(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (finished_at - started_at)) * 1000), 0)::int AS p95_run_ms
  FROM workflow_runs
  WHERE owner_id = :'owner'::uuid
    AND started_at >= now() - interval '30 days'
    AND started_at < now()
),
failing_nodes AS (
  SELECT s.node_id, count(*)::int AS failures
  FROM workflow_run_steps s
  JOIN workflow_runs r ON r.id = s.run_id
  WHERE r.owner_id = :'owner'::uuid
    AND r.started_at >= now() - interval '30 days'
    AND r.started_at < now()
    AND s.outcome = 'failed'
  GROUP BY s.node_id
  ORDER BY failures DESC, s.node_id
  LIMIT 5
)
SELECT (SELECT row_to_json(totals) FROM totals) AS totals,
(SELECT row_to_json(previous_totals) FROM previous_totals) AS previous,
(SELECT coalesce(json_agg(to_json(days) ORDER BY day), '[]'::json) FROM days) AS breakdown,
(SELECT coalesce(json_agg(to_json(categories)), '[]'::json) FROM categories) AS top_categories,
(SELECT coalesce(json_agg(to_json(entries)), '[]'::json) FROM entries) AS entries,
(SELECT email FROM owner) AS owner_email,
(SELECT row_to_json(tasks_of_the_period) FROM tasks_of_the_period) AS tasks,
(SELECT row_to_json(tasks_finished_in_the_period) FROM tasks_finished_in_the_period) AS tasks_finished,
(SELECT coalesce(json_agg(to_json(tasks_by_day)), '[]'::json) FROM tasks_by_day) AS tasks_by_day,
(SELECT row_to_json(runs_of_the_period) FROM runs_of_the_period) AS runs,
(SELECT coalesce(json_agg(to_json(failing_nodes)), '[]'::json) FROM failing_nodes) AS failing_nodes,
(SELECT coalesce(json_agg(to_json(late_tasks)), '[]'::json) FROM late_tasks) AS late_tasks;

                                                                              
                                                                             
                                                                              
\echo '== job lease: one waiting job =='
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
WITH spent AS (
    UPDATE background_jobs
       SET state           = 'failed',
           failure_reason  = 'the worker that held the job did not finish it, and the attempts are spent',
           completed_at    = now(),
           lease_owner     = NULL,
           lease_expires_at = NULL
      FROM (SELECT id
              FROM background_jobs
             WHERE state = 'running' AND lease_expires_at < now() AND attempts >= max_attempts
             FOR UPDATE SKIP LOCKED) AS exhausted
     WHERE background_jobs.id = exhausted.id
     RETURNING background_jobs.id
), candidate AS (
    SELECT id
      FROM background_jobs
     WHERE attempts < max_attempts
       AND ((state = 'pending' AND available_at <= now())
         OR (state = 'running' AND lease_expires_at < now()))
     ORDER BY available_at, created_at
     FOR UPDATE SKIP LOCKED
     LIMIT 1
), taken AS (
    UPDATE background_jobs j
       SET state           = 'running',
           lease_owner      = 'explain-worker',
           lease_expires_at = now() + make_interval(secs => 60),
           attempts         = j.attempts + 1,
           started_at       = COALESCE(j.started_at, now())
      FROM candidate c
     WHERE j.id = c.id
    RETURNING j.*
)
SELECT * FROM taken;

                                                                              
                                    
                                                                              
\echo '== due schedules =='
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT id, owner_id, name, interval_minutes, cron, deliver, next_fire_at AS due_at
FROM job_schedules
WHERE next_fire_at <= now()
ORDER BY next_fire_at
FOR UPDATE SKIP LOCKED
LIMIT 10;

ROLLBACK;
