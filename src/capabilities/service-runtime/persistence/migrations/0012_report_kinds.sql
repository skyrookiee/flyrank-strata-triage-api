                                                                              
                                        
                                                                              
  
                                                                            
                                                                    

ALTER TABLE reports
    DROP CONSTRAINT reports_kind_known;

ALTER TABLE reports
    ADD CONSTRAINT reports_kind_known CHECK (kind IN ('usage', 'operations', 'combined'));
