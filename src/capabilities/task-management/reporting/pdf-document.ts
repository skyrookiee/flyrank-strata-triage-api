   
                                                  
  
                                                                             
                                                                            
                                                                           
                                                                     
  
                                                                            
                                                             
   

import type { LayoutPage, LayoutPlan, LayoutRect, LayoutTable } from './report-layout';
import { placedCells } from './report-layout';
import { PAGE } from './report-tokens';

export function writePdfDocument(plan: LayoutPlan): Buffer {
  const pages = plan.pages;
  const kids = pages.map((_page, index) => `${5 + index * 2} 0 R`).join(' ');
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  ];

  for (const [index, page] of pages.entries()) {
    const content = pageContent(page);

    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE.width} ${PAGE.height}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + index * 2} 0 R >>`,
    );
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }

  const information = objects.length + 1;

  objects.push(
    `<< /Title (${escapeText(plan.metadata.title)}) /Author (${escapeText(plan.metadata.author)}) ` +
      `/Subject (${escapeText(plan.metadata.subject)}) /Keywords (${escapeText(plan.metadata.keywords)}) ` +
      `/Creator (Strata) /Producer (Strata) /CreationDate (${pdfDate(plan.metadata.creationDate)}) >>`,
  );

  let document = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets: number[] = [];

  for (const [index, object] of objects.entries()) {
    offsets.push(document.length);
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }

  const xrefOffset = document.length;
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;

  for (const offset of offsets) {
    document += `${offset.toFixed(0).padStart(10, '0')} 00000 n \n`;
  }

  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${information} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(document, 'latin1');
}

function pdfDate(value: Date): string {
  const moment = value
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '')
    .replace(/\.\d{3}Z$/, 'Z');

  return `D:${moment}`;
}

function pageContent(page: LayoutPage): string {
  const lines: string[] = ['q'];

  for (const block of page.blocks) {
    if (block.kind === 'text') {
      lines.push('BT');
      lines.push(`${block.bold ? '/F2' : '/F1'} ${block.size} Tf`);
      lines.push(`${colour(block.color, false)} rg`);
      lines.push(`1 0 0 1 ${block.x.toFixed(2)} ${(PAGE.height - block.y).toFixed(2)} Tm`);
      lines.push(`(${escapeText(block.text)}) Tj`);
      lines.push('ET');
      continue;
    }

    if (block.kind === 'rect') {
      lines.push(...rectangle(block));
      continue;
    }

    if (block.kind === 'line') {
      lines.push(`${colour(block.color, true)} RG`);
      lines.push(`${block.lineWidth} w`);
      lines.push(`${block.x1.toFixed(2)} ${(PAGE.height - block.y1).toFixed(2)} m`);
      lines.push(`${block.x2.toFixed(2)} ${(PAGE.height - block.y2).toFixed(2)} l`);
      lines.push('S');
      continue;
    }

    lines.push(...table(block));
  }

  lines.push('Q');

  return lines.join('\n');
}

function rectangle(block: LayoutRect): readonly string[] {
  const lines: string[] = [];
  const bottom = PAGE.height - block.y - block.height;

  if (block.fill !== null) {
    lines.push(`${colour(block.fill, false)} rg`);
  }

  if (block.stroke !== null) {
    lines.push(`${colour(block.stroke, true)} RG`);
    lines.push(`${block.lineWidth} w`);
  }

  lines.push(`${block.x.toFixed(2)} ${bottom.toFixed(2)} ${block.width.toFixed(2)} ${block.height.toFixed(2)} re`);

  if (block.fill !== null && block.stroke !== null) {
    lines.push('B');
  } else if (block.fill !== null) {
    lines.push('f');
  } else {
    lines.push('S');
  }

  return lines;
}

function table(block: LayoutTable): readonly string[] {
  const lines: string[] = [];
  const width = block.columns.reduce((total, column) => total + column.width, 0);

  lines.push(`${colour(block.fill, false)} rg`);
  lines.push(
    `${block.x.toFixed(2)} ${(PAGE.height - block.y - block.headerHeight).toFixed(2)} ${width.toFixed(2)} ${block.headerHeight.toFixed(2)} re`,
  );
  lines.push('f');
  lines.push(...rowText(block, 0, true));

  for (const [index, row] of block.rows.entries()) {
    const top = block.rowTops[index] ?? block.y;

    if (block.zebra !== null && index % 2 === 1) {
      lines.push(`${colour(block.zebra, false)} rg`);
      lines.push(
        `${block.x.toFixed(2)} ${(PAGE.height - top - row.height).toFixed(2)} ${width.toFixed(2)} ${row.height.toFixed(2)} re`,
      );
      lines.push('f');
    }

    if (row.emphasis) {
      lines.push(`${colour(block.rule, true)} RG`);
      lines.push('0.8 w');
      lines.push(`${block.x.toFixed(2)} ${(PAGE.height - top).toFixed(2)} m`);
      lines.push(`${(block.x + width).toFixed(2)} ${(PAGE.height - top).toFixed(2)} l`);
      lines.push('S');
    }

    lines.push(...rowText(block, index + 1, row.emphasis));
  }

  return lines;
}

function rowText(block: LayoutTable, row: number, bold: boolean): readonly string[] {
  const lines: string[] = ['BT'];
  lines.push(`${bold ? '/F2' : '/F1'} ${block.size} Tf`);

  for (const cell of placedCells(block, row)) {
    lines.push(`1 0 0 1 ${cell.x.toFixed(2)} ${(PAGE.height - cell.baseline).toFixed(2)} Tm`);
    lines.push(`(${escapeText(cell.text)}) Tj`);
  }

  lines.push('ET');

  return lines;
}

function colour(value: string, stroke: boolean): string {
  const hex = value.replace('#', '');
  const red = Number.parseInt(hex.slice(0, 2), 16) / 255;
  const green = Number.parseInt(hex.slice(2, 4), 16) / 255;
  const blue = Number.parseInt(hex.slice(4, 6), 16) / 255;

  return `${red.toFixed(3)} ${green.toFixed(3)} ${blue.toFixed(3)} ${stroke ? 'RG' : 'rg'}`;
}

function escapeText(value: string): string {
  let escaped = '';

  for (const character of value) {
    const code = character.codePointAt(0) ?? 63;

    if (character === '(' || character === ')' || character === '\\') {
      escaped += `\\${character}`;
      continue;
    }

    escaped += code >= 32 && code <= 255 ? character : '?';
  }

  return escaped;
}
