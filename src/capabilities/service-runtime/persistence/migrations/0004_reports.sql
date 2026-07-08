CREATE TABLE reports (
    id         uuid         PRIMARY KEY,
    owner_id   uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind       varchar(32)  NOT NULL,
    day        date         NOT NULL,
    forced     boolean      NOT NULL DEFAULT false,
    file_path  varchar(512) NOT NULL,
    byte_size  integer      NOT NULL DEFAULT 0,
    state      varchar(16)  NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT reports_kind_known CHECK (kind IN ('usage')),
    CONSTRAINT reports_state_known CHECK (state IN ('pending', 'ready')),
    CONSTRAINT reports_byte_size_positive CHECK (byte_size >= 0)
);

CREATE UNIQUE INDEX reports_owner_kind_day_key ON reports (owner_id, kind, day) WHERE forced = false;

CREATE INDEX reports_owner_created_idx ON reports (owner_id, created_at DESC, id);
