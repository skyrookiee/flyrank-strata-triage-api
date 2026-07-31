                                                                              
                       
                                                                              
  
                                                                           
                                                                           
                                                                           
  
                                                                            
                                                                      
                                                                       
  
                                                                            
                                                                           
                                                                

CREATE TABLE ai_decisions (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id         uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    task_id          uuid NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    workflow_run_id  uuid REFERENCES workflow_runs (id) ON DELETE SET NULL,
    node_id          varchar(64) NOT NULL,
    prompt_version   varchar(50) NOT NULL,
    model            varchar(100) NOT NULL,
    decision         varchar(3),
    status           varchar(16) NOT NULL,
    input_tokens     integer,
    output_tokens    integer,
    duration_ms      integer NOT NULL,
    failure_reason   varchar(64),
    created_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT ai_decisions_status_known CHECK (status IN ('success', 'failed')),
    CONSTRAINT ai_decisions_decision_known CHECK (decision IS NULL OR decision IN ('YES', 'NO')),
    CONSTRAINT ai_decisions_result_consistent CHECK (
        (status = 'failed' AND decision IS NULL AND failure_reason IS NOT NULL)
        OR (status = 'success' AND decision IS NOT NULL AND failure_reason IS NULL)
    )
);

CREATE INDEX ai_decisions_owner_created_idx ON ai_decisions (owner_id, created_at DESC, id);
CREATE INDEX ai_decisions_run_idx ON ai_decisions (workflow_run_id, node_id);
