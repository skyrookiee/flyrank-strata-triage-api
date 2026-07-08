                                                                              
                           
                                                                              
  
                                                                           
                                                                            
                                                                               
         

ALTER TABLE background_job_steps
    ADD COLUMN failure_reason varchar(200),
    ADD CONSTRAINT background_job_steps_failure_known CHECK ((state = 'failed') = (failure_reason IS NOT NULL));
