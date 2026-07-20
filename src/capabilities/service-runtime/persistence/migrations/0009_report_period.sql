                                                                              
                                 
                                                                              
  
                                                                         
                                                                         
                                                    
  
                                                                         
                                                                        
                                                                      
                    

ALTER TABLE reports
    ADD COLUMN period_from timestamptz,
    ADD COLUMN period_to   timestamptz;

UPDATE reports
   SET period_from = (day + INTERVAL '1 day') - INTERVAL '30 days',
       period_to   =  day + INTERVAL '1 day';

ALTER TABLE reports
    ALTER COLUMN period_from SET NOT NULL,
    ALTER COLUMN period_to   SET NOT NULL;
