import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { ReportData } from './report-data';
import { PAGE, planReport, tableCellX, tableRowBaseline, truncateToWidth } from './report-layout';
import type { LayoutPlan, LayoutTable } from './report-layout';
import type { ReportRenderer } from './report-renderer';

const REGULAR_FONT = 'Helvetica';
const BOLD_FONT = 'Helvetica-Bold';

@Injectable()
export class PdfKitReportRenderer implements ReportRenderer {
  render(report: ReportData): Promise<Buffer> {
    return drawPlan(planReport(report));
  }
}

function drawPlan(plan: LayoutPlan): Promise<Buffer> {
  const document = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const chunks: Buffer[] = [];

  const written = new Promise<Buffer>((resolve, reject) => {
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });

  for (const page of plan.pages) {
    document.addPage();

    for (const block of page.blocks) {
      if (block.kind === 'text') {
        drawText(document, block.text, block.x, block.y, block.size, block.bold);

        continue;
      }

      drawTable(document, block);
    }
  }

  document.end();

  return written;
}

function drawText(document: PDFKit.PDFDocument, text: string, x: number, y: number, size: number, bold: boolean): void {
  document.font(bold ? BOLD_FONT : REGULAR_FONT);
  document.fontSize(size);
  document.text(text, x, PAGE.height - y, { lineBreak: false, baseline: 'alphabetic' });
}

function drawTable(document: PDFKit.PDFDocument, table: LayoutTable): void {
  drawRow(document, table, table.header, 0, true);

  for (const [index, cells] of table.rows.entries()) {
    drawRow(document, table, cells, index + 1, false);
  }
}

function drawRow(
  document: PDFKit.PDFDocument,
  table: LayoutTable,
  cells: readonly string[],
  row: number,
  bold: boolean,
): void {
  for (const [column, cell] of cells.entries()) {
    const width = table.columns[column]?.width ?? 0;

    drawText(
      document,
      truncateToWidth(cell, width, table.size),
      tableCellX(table, column),
      tableRowBaseline(table, row),
      table.size,
      bold,
    );
  }
}
