CREATE TABLE workflow_runs (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workflow_id uuid          NOT NULL REFERENCES workflows (id) ON DELETE CASCADE,
    task_id     uuid          NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    state       varchar(20)   NOT NULL,
    started_at  timestamptz   NOT NULL DEFAULT now(),
    finished_at timestamptz,

    CONSTRAINT workflow_runs_state_known CHECK (state IN ('running', 'completed', 'failed'))
);

CREATE TABLE workflow_run_steps (
    id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id         uuid        NOT NULL REFERENCES workflow_runs (id) ON DELETE CASCADE,
    position       integer     NOT NULL,
    node_id        varchar(64) NOT NULL,
    answer         varchar(3),
    outcome        varchar(20) NOT NULL,
    failure_reason varchar(50),
    elapsed_ms     integer     NOT NULL DEFAULT 0,
    attempts       integer     NOT NULL DEFAULT 1,

    CONSTRAINT workflow_run_steps_position_unique UNIQUE (run_id, position),
    CONSTRAINT workflow_run_steps_outcome_known CHECK (outcome IN ('completed', 'failed')),
    CONSTRAINT workflow_run_steps_answer_known CHECK (answer IS NULL OR answer IN ('YES', 'NO')),
    CONSTRAINT workflow_run_steps_elapsed_positive CHECK (elapsed_ms >= 0),
    CONSTRAINT workflow_run_steps_attempts_positive CHECK (attempts >= 0)
);

CREATE INDEX workflow_runs_owner_started_idx ON workflow_runs (owner_id, started_at DESC, id);
CREATE INDEX workflow_run_steps_run_position_idx ON workflow_run_steps (run_id, position);
