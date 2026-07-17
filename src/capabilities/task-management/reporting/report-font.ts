   
                                                 
  
                                                                             
                                                                            
                                                                             
                                               
  
                                                                             
                                                                            
                                                                        
   

const REGULAR_WIDTHS = readWidths(
  '278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,' +
    '556,556,556,556,556,556,556,556,556,556,' +
    '278,278,584,584,584,556,1015,' +
    '667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,' +
    '278,278,278,469,556,333,' +
    '556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,' +
    '334,260,334,584',
);

const BOLD_WIDTHS = readWidths(
  '278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,' +
    '556,556,556,556,556,556,556,556,556,556,' +
    '333,333,584,584,584,611,975,' +
    '722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,' +
    '333,278,333,584,556,333,' +
    '556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,' +
    '389,280,389,584',
);

                                                                 
const UNKNOWN_REGULAR_WIDTH = 556;
const UNKNOWN_BOLD_WIDTH = 611;

                                                                                 
const REPLACEMENTS: Readonly<Record<string, string>> = {
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '–': '-',
  '—': '-',
  '…': '...',
  '−': '-',
  '•': '-',
  '→': '->',
  '≥': '>=',
  '≤': '<=',
  '×': 'x',
  '€': 'EUR',
  '\u00A0': ' ',
  '\u2009': ' ',
  '\u200B': '',
};

function readWidths(stated: string): readonly number[] {
  return stated.split(',').map((value) => Number.parseInt(value, 10));
}

   
                                     
  
                                                                     
                                                                           
                                                                        
                            
   
export function toPrintable(text: string): string {
  let printable = '';

  for (const character of text) {
    const replacement = REPLACEMENTS[character];

    if (replacement !== undefined) {
      printable += replacement;
      continue;
    }

    const code = character.codePointAt(0) ?? 63;

    printable += code <= 255 ? character : '?';
  }

  return printable;
}

   
                                                                          
   
export function measureText(text: string, size: number, bold = false): number {
  let thousandths = 0;

  for (const character of text) {
    thousandths += widthOf(character, bold);
  }

  return (thousandths * size) / 1000;
}

   
                                             
  
                                                                        
                                                     
   
export function truncateToWidth(text: string, width: number, size: number, bold = false): string {
  if (measureText(text, size, bold) <= width) {
    return text;
  }

  const marker = '...';
  const room = width - measureText(marker, size, bold);

  if (room <= 0) {
    return '';
  }

  let kept = '';
  let measured = 0;

  for (const character of text) {
    const next = measured + widthOf(character, bold) * (size / 1000);

    if (next > room) {
      break;
    }

    kept += character;
    measured = next;
  }

  return `${kept}${marker}`;
}

   
                                          
  
                                                                            
                                                                          
                                                                           
                                                                             
                                                                         
          
   
export function wrapText(text: string, width: number, size: number, bold = false, maxLines = 2): readonly string[] {
  const list = piecesOf(text);

  if (list.length === 0) {
    return [''];
  }

  const lines: string[] = [];
  let current = '';

  for (const piece of list) {
    const candidate = current.length === 0 ? piece.text : `${current}${piece.spaceBefore ? ' ' : ''}${piece.text}`;

    if (measureText(candidate, size, bold) <= width) {
      current = candidate;
      continue;
    }

    if (current.length > 0) {
      lines.push(current);
      current = '';
    }

    if (measureText(piece.text, size, bold) <= width) {
      current = piece.text;
      continue;
    }

    let chunk = '';

    for (const character of piece.text) {
      const attempt = chunk + character;

      if (measureText(attempt, size, bold) > width && chunk.length > 0) {
        lines.push(chunk);
        chunk = character;
        continue;
      }

      chunk = attempt;
    }

    current = chunk;
  }

  if (current.length > 0) {
    lines.push(current);
  }

  const kept = lines.slice(0, Math.max(1, maxLines));

  if (lines.length > kept.length) {
    const last = kept.length - 1;

    kept[last] = `${kept[last] ?? ''}...`;
  }

  return kept.map((line) => truncateToWidth(line, width, size, bold));
}

interface Piece {
  readonly text: string;
  readonly spaceBefore: boolean;
}

   
                                                                     
  
                                                                           
                                                 
   
function piecesOf(text: string): readonly Piece[] {
  const pieces: Piece[] = [];
  const words = text.split(/\s+/).filter((word) => word.length > 0);

  for (const word of words) {
    const parts = word.split(/(?<=[-_/.])/);

    for (const [index, part] of parts.entries()) {
      if (part.length === 0) {
        continue;
      }

      pieces.push({ text: part, spaceBefore: index === 0 && pieces.length > 0 });
    }
  }

  return pieces;
}

function widthOf(character: string, bold: boolean): number {
  const table = bold ? BOLD_WIDTHS : REGULAR_WIDTHS;
  const code = character.codePointAt(0) ?? 0;

  if (code >= 32 && code <= 126) {
    return table[code - 32] ?? (bold ? UNKNOWN_BOLD_WIDTH : UNKNOWN_REGULAR_WIDTH);
  }

  const plain = character.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (plain.length === 1) {
    const plainCode = plain.codePointAt(0) ?? 0;

    if (plainCode >= 32 && plainCode <= 126) {
      return table[plainCode - 32] ?? (bold ? UNKNOWN_BOLD_WIDTH : UNKNOWN_REGULAR_WIDTH);
    }
  }

  return bold ? UNKNOWN_BOLD_WIDTH : UNKNOWN_REGULAR_WIDTH;
}
