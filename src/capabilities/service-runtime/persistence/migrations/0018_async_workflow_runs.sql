                                                                              
                                 
                                                                              
  
                                                                           
                                                                              
                                                                             
                                                                              
            
  
                                                                              
                                                                            
                             
  
                                                                           

ALTER TABLE workflow_runs
    DROP CONSTRAINT workflow_runs_state_known;

ALTER TABLE workflow_runs
    ADD CONSTRAINT workflow_runs_state_known CHECK (state IN ('pending', 'running', 'completed', 'failed'));

ALTER TABLE background_jobs
    DROP CONSTRAINT background_jobs_name_known;

ALTER TABLE background_jobs
    ADD CONSTRAINT background_jobs_name_known CHECK (name IN ('report', 'workflow_run'));

CREATE INDEX background_jobs_lease_idx ON background_jobs (lease_expires_at) WHERE state = 'running';
