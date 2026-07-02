CREATE TYPE task_status AS ENUM ('open', 'in_progress', 'done');
CREATE TYPE task_priority AS ENUM ('low', 'medium', 'high');
CREATE TYPE task_category AS ENUM ('bug', 'feature', 'chore', 'research', 'other');
CREATE TYPE ai_run_status AS ENUM ('success', 'repaired', 'failed');

CREATE TABLE users (
    id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    email         varchar(320) NOT NULL,
    password_hash text        NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_key ON users (lower(email));

CREATE TABLE tasks (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    title       varchar(200)  NOT NULL,
    description text          NOT NULL DEFAULT '',
    status      task_status   NOT NULL DEFAULT 'open',
    priority    task_priority,
    category    task_category,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT tasks_title_not_blank CHECK (btrim(title) <> '')
);

CREATE INDEX tasks_owner_created_idx ON tasks (owner_id, created_at DESC, id);
CREATE INDEX tasks_owner_status_idx  ON tasks (owner_id, status);
CREATE INDEX tasks_owner_category_idx ON tasks (owner_id, category);
CREATE INDEX tasks_owner_priority_idx ON tasks (owner_id, priority);

CREATE TABLE ai_classifications (
    id                  uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id             uuid          NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    status              ai_run_status NOT NULL,
    category            task_category,
    priority            task_priority,
    confidence          numeric(4,3),
    reason              varchar(500),
    suggested_labels    text[]        NOT NULL DEFAULT '{}',
    failure_reason      varchar(64),
    model               varchar(100)  NOT NULL,
    prompt_version      varchar(50)   NOT NULL,
    provider_request_id varchar(100),
    input_tokens        integer,
    output_tokens       integer,
    duration_ms         integer,
    repair_count        smallint      NOT NULL DEFAULT 0,
    created_at          timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT ai_classifications_result_consistent CHECK (
        (
            status = 'failed'
            AND category IS NULL
            AND priority IS NULL
            AND confidence IS NULL
            AND reason IS NULL
            AND failure_reason IS NOT NULL
        )
        OR (
            status IN ('success', 'repaired')
            AND category IS NOT NULL
            AND priority IS NOT NULL
            AND confidence IS NOT NULL
            AND confidence >= 0
            AND confidence <= 1
            AND reason IS NOT NULL
            AND failure_reason IS NULL
        )
    )
);

CREATE INDEX ai_classifications_task_created_idx ON ai_classifications (task_id, created_at DESC, id);
CREATE INDEX ai_classifications_created_idx      ON ai_classifications (created_at DESC);
