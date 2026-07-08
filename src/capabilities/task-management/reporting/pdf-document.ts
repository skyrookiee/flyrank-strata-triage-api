import type { LayoutPage, LayoutPlan, LayoutTable } from './report-layout';
import { PAGE, tableCellX, tableRowBaseline, truncateToWidth } from './report-layout';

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

  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(document, 'latin1');
}

function pageContent(page: LayoutPage): string {
  const lines: string[] = ['BT'];

  for (const block of page.blocks) {
    if (block.kind === 'text') {
      lines.push(`${block.bold ? '/F2' : '/F1'} ${block.size} Tf`);
      lines.push(`1 0 0 1 ${block.x.toFixed(2)} ${block.y.toFixed(2)} Tm`);
      lines.push(`(${escapeText(block.text)}) Tj`);
      continue;
    }

    drawRow(lines, block, block.header, 0, true);

    for (const [index, cells] of block.rows.entries()) {
      drawRow(lines, block, cells, index + 1, false);
    }
  }

  lines.push('ET');

  return lines.join('\n');
}

function drawRow(lines: string[], table: LayoutTable, cells: readonly string[], row: number, bold: boolean): void {
  lines.push(`${bold ? '/F2' : '/F1'} ${table.size} Tf`);
  const baseline = tableRowBaseline(table, row).toFixed(2);

  for (const [column, cell] of cells.entries()) {
    const width = table.columns[column]?.width ?? 0;
    lines.push(`1 0 0 1 ${tableCellX(table, column).toFixed(2)} ${baseline} Tm`);
    lines.push(`(${escapeText(truncateToWidth(cell, width, table.size))}) Tj`);
  }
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
