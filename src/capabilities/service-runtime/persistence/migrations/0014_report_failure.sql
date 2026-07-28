                                                                              
                                         
                                                                              
  
                                                                             
                                                                           
                                                                        
                                                                   
  
                                                                          
                                                              

ALTER TABLE reports
    ADD COLUMN failure_reason text;

ALTER TABLE reports
    DROP CONSTRAINT reports_state_known;

ALTER TABLE reports
    ADD CONSTRAINT reports_state_known CHECK (state IN ('pending', 'ready', 'failed', 'expired'));
