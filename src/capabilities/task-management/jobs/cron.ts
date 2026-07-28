   
                                 
  
                                                                         
                                                                           
                                                                       
                                                                          
                                                                          
                                                            
  
                                                                       
                                                                      
                                  
   

export interface CronExpression {
  readonly minutes: readonly number[];
  readonly hours: readonly number[];
  readonly daysOfMonth: readonly number[];
  readonly months: readonly number[];
  readonly daysOfWeek: readonly number[];
  readonly everyDayOfMonth: boolean;
  readonly everyDayOfWeek: boolean;
  readonly text: string;
}

   
                                          
  
                                                                           
                                                       
   
export function parseCron(text: string): CronExpression | null {
  const fields = text.trim().split(/\s+/);

  if (fields.length !== 5) {
    return null;
  }

  const minutes = parseField(fields[0] ?? '', 0, 59);
  const hours = parseField(fields[1] ?? '', 0, 23);
  const daysOfMonth = parseField(fields[2] ?? '', 1, 31);
  const months = parseField(fields[3] ?? '', 1, 12);
  const daysOfWeek = parseField(fields[4] ?? '', 0, 6);

  if (minutes === null || hours === null || daysOfMonth === null || months === null || daysOfWeek === null) {
    return null;
  }

  return {
    minutes,
    hours,
    daysOfMonth,
    months,
    daysOfWeek,
    everyDayOfMonth: (fields[2] ?? '').trim() === '*',
    everyDayOfWeek: (fields[4] ?? '').trim() === '*',
    text: fields.join(' '),
  };
}

   
                                                        
  
                                                                    
                                                                         
                                                             
   
export function nextFire(expression: CronExpression, after: Date): Date | null {
  const start = new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), after.getUTCDate()));

  for (let offset = 0; offset <= 366; offset += 1) {
    const day = new Date(start.getTime() + offset * 86_400_000);

    if (!expression.months.includes(day.getUTCMonth() + 1) || !matchesDay(expression, day)) {
      continue;
    }

    for (const hour of expression.hours) {
      for (const minute of expression.minutes) {
        const moment = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour, minute));

        if (moment.getTime() > after.getTime()) {
          return moment;
        }
      }
    }
  }

  return null;
}

   
                                                  
  
                                                                           
                                                                      
                                             
   
function matchesDay(expression: CronExpression, day: Date): boolean {
  const byMonth = expression.daysOfMonth.includes(day.getUTCDate());
  const byWeek = expression.daysOfWeek.includes(day.getUTCDay());

  if (expression.everyDayOfMonth && expression.everyDayOfWeek) {
    return true;
  }

  if (expression.everyDayOfMonth) {
    return byWeek;
  }

  if (expression.everyDayOfWeek) {
    return byMonth;
  }

  return byMonth || byWeek;
}

function parseField(text: string, minimum: number, maximum: number): readonly number[] | null {
  const trimmed = text.trim();

  if (trimmed === '') {
    return null;
  }

  const values = new Set<number>();

  for (const term of trimmed.split(',')) {
    const parsed = parseTerm(term.trim(), minimum, maximum);

    if (parsed === null) {
      return null;
    }

    for (const value of parsed) {
      values.add(value);
    }
  }

  return [...values].sort((left, right) => left - right);
}

function parseTerm(term: string, minimum: number, maximum: number): readonly number[] | null {
  if (term === '') {
    return null;
  }

  const parts = term.split('/');

  if (parts.length > 2) {
    return null;
  }

  const step = parts.length === 2 ? Number(parts[1]) : 1;

  if (!Number.isInteger(step) || step < 1) {
    return null;
  }

  const range = parts[0] ?? '';
  let from = minimum;
  let to = maximum;

  if (range !== '*') {
    const bounds = range.split('-');

    if (bounds.length > 2) {
      return null;
    }

    const first = Number(bounds[0]);
    const last = bounds.length === 2 ? Number(bounds[1]) : Number(bounds[0]);

    if (
      (bounds[0] ?? '').trim() === '' ||
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < minimum ||
      last > maximum ||
      first > last
    ) {
      return null;
    }

    from = first;
    to = last;
  }

  const values: number[] = [];

  for (let value = from; value <= to; value += step) {
    values.push(value);
  }

  return values;
}
