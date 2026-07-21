                                                                              
                            
                                                                              
  
                                                                         
                                                                          
                                                                         
                                                                        
                
  
                                                                           
                                                                        
                                                               

ALTER TABLE reports
    ADD COLUMN params_hash varchar(64);

UPDATE reports
   SET params_hash = md5(kind || '|' || day || '|30');

ALTER TABLE reports
    ALTER COLUMN params_hash SET NOT NULL;

DROP INDEX reports_owner_kind_day_key;

CREATE UNIQUE INDEX reports_owner_kind_day_params_key
    ON reports (owner_id, kind, day, params_hash)
    WHERE forced = false;
