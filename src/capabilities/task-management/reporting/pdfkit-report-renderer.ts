   
                                                       
  
                                                                         
                                                                        
                                                                            
                                                                           
   

import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import type { LayoutLine, LayoutPlan, LayoutRect, LayoutTable } from './report-layout';
import { planReport, placedCells } from './report-layout';
import type { ReportData } from './report-data';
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
  const document = new PDFDocument({
    size: 'A4',
    margin: 0,
    autoFirstPage: false,
    info: {
      Title: plan.metadata.title,
      Author: plan.metadata.author,
      Subject: plan.metadata.subject,
      Keywords: plan.metadata.keywords,
      Creator: 'Strata',
      Producer: 'Strata',
      CreationDate: plan.metadata.creationDate,
    },
  });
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
        drawText(document, block.text, block.x, block.y, block.size, block.bold, block.color);
        continue;
      }

      if (block.kind === 'rect') {
        drawRect(document, block);
        continue;
      }

      if (block.kind === 'line') {
        drawLine(document, block);
        continue;
      }

      drawTable(document, block);
    }
  }

  document.end();

  return written;
}

function drawText(
  document: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  size: number,
  bold: boolean,
  color: string,
): void {
  document.font(bold ? BOLD_FONT : REGULAR_FONT);
  document.fontSize(size);
  document.fillColor(color);
  document.text(text, x, y, { lineBreak: false, baseline: 'alphabetic' });
}

function drawRect(document: PDFKit.PDFDocument, block: LayoutRect): void {
  document.rect(block.x, block.y, block.width, block.height);

  if (block.fill !== null && block.stroke !== null) {
    document.fillAndStroke(block.fill, block.stroke);
    document.lineWidth(block.lineWidth);
    return;
  }

  if (block.fill !== null) {
    document.fillColor(block.fill);
    document.fill();
    return;
  }

  document.strokeColor(block.stroke ?? 'black');
  document.lineWidth(block.lineWidth);
  document.stroke();
}

function drawLine(document: PDFKit.PDFDocument, block: LayoutLine): void {
  document.moveTo(block.x1, block.y1);
  document.lineTo(block.x2, block.y2);
  document.strokeColor(block.color);
  document.lineWidth(block.lineWidth);
  document.stroke();
}

function drawTable(document: PDFKit.PDFDocument, table: LayoutTable): void {
  const width = table.columns.reduce((total, column) => total + column.width, 0);

  document.rect(table.x, table.y, width, table.headerHeight);
  document.fillColor(table.fill);
  document.fill();

  for (const cell of placedCells(table, 0)) {
    drawText(document, cell.text, cell.x, cell.baseline, table.size, true, '#0F172A');
  }

  document.moveTo(table.x, table.y + table.headerHeight);
  document.lineTo(table.x + width, table.y + table.headerHeight);
  document.strokeColor(table.rule);
  document.lineWidth(0.6);
  document.stroke();

  for (const [index, row] of table.rows.entries()) {
    const top = table.rowTops[index] ?? table.y;

    if (table.zebra !== null && index % 2 === 1) {
      document.rect(table.x, top, width, row.height);
      document.fillColor(table.zebra);
      document.fill();
    }

    if (row.emphasis) {
      document.moveTo(table.x, top);
      document.lineTo(table.x + width, top);
      document.strokeColor(table.rule);
      document.lineWidth(0.8);
      document.stroke();
    }

    for (const cell of placedCells(table, index + 1)) {
      const color = row.colors?.[cell.column] ?? '#0F172A';

      drawText(document, cell.text, cell.x, cell.baseline, table.size, row.emphasis, color);
    }
  }
}
