                                                                              
                                                  
                                                                              
  
                                                                              
                                                                              
                                                                

CREATE TABLE job_schedules (
    id               uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name             varchar(64)  NOT NULL,
    interval_minutes integer      NOT NULL,
    next_fire_at     timestamptz  NOT NULL,
    created_at       timestamptz  NOT NULL DEFAULT now(),

    CONSTRAINT job_schedules_name_known CHECK (name IN ('report')),
    CONSTRAINT job_schedules_interval_known CHECK (interval_minutes >= 1),
    CONSTRAINT job_schedules_owner_name_unique UNIQUE (owner_id, name)
);

CREATE INDEX job_schedules_due_idx ON job_schedules (next_fire_at);

                                                                              
           
                                                                              
  
                                                                                
                                                                                

CREATE TABLE job_schedule_fires (
    id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    schedule_id uuid        NOT NULL REFERENCES job_schedules (id) ON DELETE CASCADE,
    job_id      uuid        REFERENCES background_jobs (id) ON DELETE SET NULL,
    due_at      timestamptz NOT NULL,
    fired_at    timestamptz NOT NULL DEFAULT now(),
    late        boolean     NOT NULL DEFAULT false
);

CREATE INDEX job_schedule_fires_schedule_idx ON job_schedule_fires (schedule_id, fired_at DESC);
