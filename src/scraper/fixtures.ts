import type { Fetcher, FetchedPage } from './fetch';
import { FetchError } from './fetch';

   
                                       
  
                                                                          
                                                                       
                                                                             
                                                                            
   
const TITLES = [
  'A Light in the Attic',
  'Tipping the Velvet',
  'Soumission',
  'Sharp Objects',
  'Sapiens: A Brief History of Humankind',
  'The Requiem Red',
  'The Dirty Little Secrets of Getting Your Dream Job',
  'The Coming Woman',
  'The Boys in the Boat',
  'The Black Maria',
  'Starving Hearts',
  'Shakespeare’s Sonnets',
  'Set Me Free',
  'Scott Pilgrim’s Precious Little Life',
  'Rip it Up and Start Again',
  'Our Band Could Be Your Life',
  'Olio',
  'Mesaerion: The Best Science Fiction Stories 1800-1849',
  'Libertarianism for Beginners',
  'It’s Only the Himalayas',
  'In Her Wake',
  'How Music Works',
  'Foolproof Preserving',
  'Fields of Blood',
  'Dark Notes',
  'Deliciously Ella Every Day',
  'Decorum',
  'Debt-Free Forever',
  'Cutting for Stone',
  'Clockwork Angel',
  'Carrie: A Novel',
  'Black Dust',
  'Birdsong: A Story in Pictures',
  'All the Light We Cannot See',
  'A Flight of Arrows',
  'Voyager: The Golden Age',
  'The Keeper of Lost Things',
  'The Silent Wife',
  'The Nest',
  'The Girl on the Train',
  'The Couple Next Door',
  'Behind Closed Doors',
  'The Woman in Cabin 10',
  'Everything I Never Told You',
  'The Light Between Oceans',
  'Me Before You',
  'The Storied Life of A. J. Fikry',
  'The Little Paris Bookshop',
  'The Readers of Broken Wheel Recommend',
  'The Guernsey Literary and Potato Peel Pie Society',
  'The Nightingale',
  'All the Missing Girls',
  'The Dry',
  'Big Little Lies',
  'The Husband’s Secret',
  'Truly Madly Guilty',
  'What Alice Forgot',
  'The Hypnotist’s Love Story',
  'The Last Anniversary',
  'The Midnight Library',
];

const RATINGS = ['One', 'Two', 'Three', 'Four', 'Five'];

export const FIXTURE_BASE = 'https://books.toscrape.com/catalogue';

export function fixtureCataloguePages(): string[] {
  return [1, 2, 3].map((page) => `${FIXTURE_BASE}/page-${page}.html`);
}

export function fixtureBookUrl(index: number): string {
  return `${FIXTURE_BASE}/book-${index + 1}/index.html`;
}

export function fixtureBrokenUrl(): string {
  return `${FIXTURE_BASE}/a-book-that-does-not-exist_9999/index.html`;
}

function priceOf(index: number): string {
  return `£${(10 + index * 0.77).toFixed(2)}`;
}

function catalogueHtml(page: number): string {
  const pods = TITLES.slice((page - 1) * 20, page * 20)
    .map((title, offset) => {
      const index = (page - 1) * 20 + offset;

      return [
        '<article class="product_pod">',
        `<h3><a href="${fixtureBookUrl(index)}" title="${title}">${title}</a></h3>`,
        `<p class="price_color">${priceOf(index)}</p>`,
        '<p class="instock availability"><i class="icon-ok"></i> In stock</p>',
        '</article>',
      ].join('');
    })
    .join('\n');

  return `<!doctype html><html><body><div class="page_inner"><section>${pods}</section></div></body></html>`;
}

function bookHtml(index: number): string {
  const title = TITLES[index] ?? `A book ${index + 1}`;
  const description =
    index === 3 || index === 17
      ? ''
      : `<div id="product_description" class="sub-header"><h2>Product Description</h2></div><p>  ${title} is a fixture book, written to prove the parser keeps the page's own words.  </p>`;

  return [
    '<!doctype html><html><body>',
    '<div class="col-sm-8 col-md-9">',
    `<div class="product_main"><h1>  ${title}  </h1>`,
    `<p class="price_color">${priceOf(index)}</p>`,
    '<p class="instock availability"><i class="icon-ok"></i> In stock (22 available)</p>',
    `<p class="star-rating ${RATINGS[index % RATINGS.length] ?? 'Three'}"><i class="icon-star"></i></p>`,
    '</div>',
    description,
    '</div>',
    '</body></html>',
  ].join('\n');
}

   
                         
  
                                                                           
                                                                             
                                 
   
export class FixtureFetcher implements Fetcher {
  get(url: string): Promise<FetchedPage> {
    const catalogue = /\/catalogue\/page-([123])\.html$/.exec(url);

    if (catalogue?.[1] !== undefined) {
      return Promise.resolve({ status: 200, body: catalogueHtml(Number(catalogue[1])) });
    }

    const detail = /\/catalogue\/book-(\d+)\/index\.html$/.exec(url);

    if (detail?.[1] !== undefined) {
      const index = Number(detail[1]) - 1;

      if (index >= 0 && index < TITLES.length) {
        return Promise.resolve({ status: 200, body: bookHtml(index) });
      }
    }

    return Promise.reject(new FetchError('the page answered 404', 404));
  }

  hits(): number {
    return 0;
  }
}
