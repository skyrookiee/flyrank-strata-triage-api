                                                                              
                                                
                                                                              
  
                                                                           
                                                                            
                                                                      
            

ALTER TABLE job_schedules
    ADD COLUMN deliver varchar(16) NOT NULL DEFAULT 'none';

ALTER TABLE job_schedules
    DROP CONSTRAINT job_schedules_name_known;

ALTER TABLE job_schedules
    ADD CONSTRAINT job_schedules_name_known CHECK (name IN ('report'));

ALTER TABLE job_schedules
    ADD CONSTRAINT job_schedules_deliver_known CHECK (deliver IN ('none', 'email'));
