                                                                              
                                      
                                                                              
  
                                                                          
                                                                           
                               
  
                                                                    
                                                                            
                                                                         
                                                                            
                                  

CREATE TABLE report_deliveries (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id       uuid NOT NULL REFERENCES reports (id) ON DELETE CASCADE,
    recipient       varchar(320) NOT NULL,
    state           varchar(16) NOT NULL DEFAULT 'pending',
    attempts        integer NOT NULL DEFAULT 0,
    last_attempt_at timestamptz NOT NULL DEFAULT now(),
    sent_at         timestamptz,
    failure_reason  varchar(200),
    created_at      timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT report_deliveries_recipient_unique UNIQUE (report_id, recipient),
    CONSTRAINT report_deliveries_state_known CHECK (state IN ('pending', 'sending', 'sent', 'failed')),
    CONSTRAINT report_deliveries_result_consistent CHECK ((state = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX report_deliveries_report_idx ON report_deliveries (report_id);
