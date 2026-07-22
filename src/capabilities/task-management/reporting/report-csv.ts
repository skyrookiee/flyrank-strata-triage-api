import type { ReportEntry } from './report-data';

   
                                                 
  
                                                                         
                                                                            
                                                                              
                                                                       
   
export function toCsv(entries: readonly ReportEntry[]): string {
  const header = ['ref', 'when', 'status', 'category', 'model', 'tokens_in', 'tokens_out', 'duration_ms'];

  const rows = entries.map((entry) =>
    [
      entry.id,
      entry.createdAt.toISOString(),
      entry.status,
      entry.category ?? '',
      entry.model,
      entry.inputTokens === null ? '' : String(entry.inputTokens),
      entry.outputTokens === null ? '' : String(entry.outputTokens),
      entry.durationMs === null ? '' : String(entry.durationMs),
    ]
      .map(quote)
      .join(','),
  );

  return [header.join(','), ...rows].join('\n');
}

function quote(value: string): string {
  if (!value.includes(',') && !value.includes('"') && !value.includes('\n')) {
    return value;
  }

  return `"${value.replace(/"/g, '""')}"`;
}
