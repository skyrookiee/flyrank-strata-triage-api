                                                                              
                              
                                                                              
  
                                                                            
                                                                            
                                                  
  
                                                                          
                                                                          
                                                                              
                                                                              
          
  
                                                                            
                                   

ALTER TABLE refresh_tokens
    ADD COLUMN family_id uuid;

UPDATE refresh_tokens
   SET family_id = id;

ALTER TABLE refresh_tokens
    ALTER COLUMN family_id SET NOT NULL;

ALTER TABLE refresh_tokens
    ADD COLUMN replaced_by uuid REFERENCES refresh_tokens (id) ON DELETE SET NULL;

CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
