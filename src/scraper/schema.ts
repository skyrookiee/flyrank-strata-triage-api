import { z } from 'zod';

   
                                                                   
  
                                                                     
                                                                  
   
export const bookRecordSchema = z.object({
  title: z.string().min(1),
  product_url: z.string().url(),
  price_text: z.string().min(1),
  price_gbp: z.number().nonnegative(),
  availability_text: z.string().min(1),
  rating_text: z.string().min(1),
  description: z.string().min(1).nullable(),
  source_page: z.string().url(),
  fetched_at: z.string().datetime(),
});

export type BookRecord = z.infer<typeof bookRecordSchema>;

export const errorRecordSchema = z.object({
  url: z.string(),
  reason: z.string().min(1),
});

export type ErrorRecord = z.infer<typeof errorRecordSchema>;

export interface RunReport {
  readonly started_at: string;
  readonly duration_ms: number;
  readonly catalogue_pages: number;
  readonly discovered: number;
  readonly unique_urls: number;
  readonly detail_pages: number;
  readonly cache_hits: number;
  readonly fetched: number;
  readonly valid: number;
  readonly invalid: number;
  readonly failed_pages: number;
  readonly errors: readonly ErrorRecord[];
}
