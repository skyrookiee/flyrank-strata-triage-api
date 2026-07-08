CREATE TABLE background_jobs (
    id               uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name             varchar(64)  NOT NULL,
    payload          jsonb        NOT NULL DEFAULT '{}'::jsonb,
    state            varchar(16)  NOT NULL DEFAULT 'pending',
    attempts         integer      NOT NULL DEFAULT 0,
    max_attempts     integer      NOT NULL DEFAULT 3,
    available_at     timestamptz  NOT NULL DEFAULT now(),
    lease_owner      varchar(128),
    lease_expires_at timestamptz,
    result           jsonb,
    failure_reason   varchar(200),
    created_at       timestamptz  NOT NULL DEFAULT now(),
    started_at       timestamptz,
    completed_at     timestamptz,

    CONSTRAINT background_jobs_name_known CHECK (name IN ('report')),
    CONSTRAINT background_jobs_state_known CHECK (state IN ('pending', 'running', 'done', 'failed')),
    CONSTRAINT background_jobs_attempts_known CHECK (attempts >= 0 AND attempts <= max_attempts),
    CONSTRAINT background_jobs_result_known CHECK ((state = 'done') = (result IS NOT NULL)),
    CONSTRAINT background_jobs_failure_known CHECK ((state = 'failed') = (failure_reason IS NOT NULL))
);

CREATE INDEX background_jobs_ready_idx ON background_jobs (available_at, created_at) WHERE state = 'pending';
CREATE INDEX background_jobs_owner_created_idx ON background_jobs (owner_id, created_at DESC, id);

CREATE TABLE background_job_steps (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id      uuid        NOT NULL REFERENCES background_jobs (id) ON DELETE CASCADE,
    position    integer     NOT NULL,
    name        varchar(64) NOT NULL,
    state       varchar(16) NOT NULL DEFAULT 'running',
    output      jsonb,
    started_at  timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,

    CONSTRAINT background_job_steps_position_unique UNIQUE (job_id, position),
    CONSTRAINT background_job_steps_state_known CHECK (state IN ('running', 'done', 'failed')),
    CONSTRAINT background_job_steps_output_known CHECK ((state = 'done') = (output IS NOT NULL))
);

CREATE INDEX background_job_steps_job_position_idx ON background_job_steps (job_id, position);
