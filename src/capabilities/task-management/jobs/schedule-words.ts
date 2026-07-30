import { parseCron } from './cron';
import type { CronExpression } from './cron';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

   
                                               
  
                                                                         
                                                                            
                                                                      
                                                                          
   
export function describeSchedule(intervalMinutes: number | null, cron: string | null): string {
  if (intervalMinutes !== null) {
    return intervalMinutes === 1 ? 'every minute' : `every ${intervalMinutes} minutes`;
  }

  const expression = parseCron(cron ?? '');

  if (expression === null) {
    return cron ?? 'a clock the service cannot read';
  }

  return describeCron(expression);
}

   
                        
  
                                                                             
                                                                            
                                                                     
              
   
function describeCron(expression: CronExpression): string {
  const minute = expression.minutes.length === 1 ? expression.minutes[0] : undefined;
  const hour = expression.hours.length === 1 ? expression.hours[0] : undefined;

  if (minute === undefined || hour === undefined) {
    return expression.text;
  }

  const everyDay = expression.everyDayOfMonth && expression.months.length === 12;
  const clock = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

  if (everyDay && expression.everyDayOfWeek) {
    return `every day at ${clock}`;
  }

  if (everyDay && expression.daysOfWeek.length === 1) {
    const day = expression.daysOfWeek[0] ?? 0;

    return `every ${DAY_NAMES[day]} at ${clock}`;
  }

  return expression.text;
}
