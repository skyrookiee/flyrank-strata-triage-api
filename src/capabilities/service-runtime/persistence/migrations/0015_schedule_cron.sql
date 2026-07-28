                                                                              
                             
                                                                              
  
                                                                          
                                                                          
                                                                            
                                                                        
           

ALTER TABLE job_schedules
    ADD COLUMN cron varchar(64);

ALTER TABLE job_schedules
    ALTER COLUMN interval_minutes DROP NOT NULL;

ALTER TABLE job_schedules
    DROP CONSTRAINT job_schedules_interval_known;

ALTER TABLE job_schedules
    ADD CONSTRAINT job_schedules_interval_known CHECK (
        (interval_minutes IS NOT NULL AND interval_minutes >= 1 AND cron IS NULL)
        OR (interval_minutes IS NULL AND cron IS NOT NULL)
    );
