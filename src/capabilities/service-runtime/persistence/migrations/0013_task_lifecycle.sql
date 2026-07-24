                                                                              
                     
                                                                              
  
                                                                           
                                                                          
                                                                            
        
  
                                                                      
                                

ALTER TABLE tasks
    ADD COLUMN due_at       timestamptz,
    ADD COLUMN completed_at timestamptz,
    ADD COLUMN archived_at  timestamptz;

CREATE INDEX tasks_owner_due_idx ON tasks (owner_id, due_at) WHERE archived_at IS NULL;

CREATE INDEX tasks_owner_open_idx ON tasks (owner_id, status) WHERE archived_at IS NULL;
