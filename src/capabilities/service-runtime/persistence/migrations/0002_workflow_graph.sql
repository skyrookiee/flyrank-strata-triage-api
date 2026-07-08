CREATE TABLE workflows (
    id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    uuid          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        varchar(200)  NOT NULL,
    graph       jsonb         NOT NULL,
    created_at  timestamptz   NOT NULL DEFAULT now(),
    updated_at  timestamptz   NOT NULL DEFAULT now(),

    CONSTRAINT workflows_name_not_blank CHECK (btrim(name) <> '')
);

CREATE INDEX workflows_owner_created_idx ON workflows (owner_id, created_at DESC, id);
