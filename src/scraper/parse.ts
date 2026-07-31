import type { BookRecord } from './schema';

export class ScrapeParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScrapeParseError';
  }
}

const ENTITIES: Readonly<Record<string, string>> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
};

                                                                                      
export function textOf(fragment: string): string {
  return fragment
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp);/g, (entity) => ENTITIES[entity] ?? entity)
    .replace(/\s+/g, ' ')
    .trim();
}

function oneOf(html: string, pattern: RegExp, what: string): string {
  const match = pattern.exec(html);

  if (match?.[1] === undefined) {
    throw new ScrapeParseError(`the page does not carry ${what}`);
  }

  return match[1];
}

   
                                                    
  
                                                                              
                                                                              
                                                                              
                   
   
export function parseCatalogue(html: string, pageUrl: string): string[] {
  const found = new Set<string>();

  for (const match of html.matchAll(/<h3>\s*<a\s+href="([^"]+)"/g)) {
    const href = match[1];

    if (href === undefined) {
      continue;
    }

    const absolute = new URL(href, pageUrl);
    absolute.hash = '';

    found.add(absolute.toString());
  }

  return [...found];
}

function priceFrom(text: string): number {
  const match = /(\d+(?:\.\d{1,2})?)/.exec(text);
  const value = match?.[1];

  if (value === undefined) {
    throw new ScrapeParseError(`the price "${text}" carries no number`);
  }

  return Number(value);
}

   
                                                                    
  
                                                                              
                                                                          
                                                                          
                                             
   
export function parseBook(html: string, url: string, sourcePage: string, fetchedAt: string): BookRecord {
  const product = oneOf(html, /<div class="product_main">([\s\S]*?)<\/div>/, 'a product block');
  const title = textOf(oneOf(product, /<h1[^>]*>([\s\S]*?)<\/h1>/, 'a title'));
  const priceText = textOf(oneOf(product, /<p class="price_color">([\s\S]*?)<\/p>/, 'a price'));
  const availability = textOf(oneOf(product, /<p class="instock availability">([\s\S]*?)<\/p>/, 'an availability'));
  const rating = oneOf(product, /<p class="star-rating ([A-Za-z]+)"[^>]*>/, 'a star rating');
  const descriptionMatch = /<div id="product_description"[\s\S]*?<\/div>\s*<p>([\s\S]*?)<\/p>/.exec(html);
  const description = descriptionMatch?.[1] === undefined ? null : textOf(descriptionMatch[1]);

  if (title.length === 0 || priceText.length === 0 || availability.length === 0) {
    throw new ScrapeParseError('the product block has an empty required field');
  }

  return {
    title,
    product_url: url,
    price_text: priceText,
    price_gbp: priceFrom(priceText),
    availability_text: availability,
    rating_text: rating,
    description,
    source_page: sourcePage,
    fetched_at: fetchedAt,
  };
}
