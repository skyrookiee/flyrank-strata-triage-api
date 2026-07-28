   
                                                   
  
                                                                         
                                                                          
                                                                      
                                 
   
export interface Schedule {
  readonly id: string;
  readonly ownerId: string;
  readonly name: string;
  readonly intervalMinutes: number | null;
  readonly cron: string | null;
  readonly nextFireAt: Date;
  readonly createdAt: Date;
}

export interface ScheduleFire {
  readonly id: string;
  readonly scheduleId: string;
  readonly jobId: string | null;
  readonly dueAt: Date;
  readonly firedAt: Date;
  readonly late: boolean;
}
