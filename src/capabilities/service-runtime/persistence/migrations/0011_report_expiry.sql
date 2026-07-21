                                                                              
                              
                                                                              
  
                                                                            
                                                                            
                                                       
  
                                                                            
                                                                          
                                                           
  
                                                                             
                                                                           

ALTER TABLE reports
    ADD COLUMN expires_at timestamptz;

UPDATE reports
   SET expires_at = created_at + INTERVAL '90 days';

ALTER TABLE reports
    ALTER COLUMN expires_at SET NOT NULL;

CREATE INDEX reports_expiry_idx ON reports (expires_at) WHERE state <> 'expired';

ALTER TABLE reports
    DROP CONSTRAINT reports_state_known;

ALTER TABLE reports
    ADD CONSTRAINT reports_state_known CHECK (state IN ('pending', 'ready', 'expired'));
