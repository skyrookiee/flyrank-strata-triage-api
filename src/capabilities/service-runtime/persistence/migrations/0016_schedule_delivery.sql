                                                                              
                                                
                                                                              
  
                                                                           
                                                                            
                                                                      
            
  
                                                                         
                                      

ALTER TABLE job_schedules
    ADD COLUMN deliver varchar(16) NOT NULL DEFAULT 'none';

ALTER TABLE job_schedules
    ADD CONSTRAINT job_schedules_deliver_known CHECK (deliver IN ('none', 'email'));
