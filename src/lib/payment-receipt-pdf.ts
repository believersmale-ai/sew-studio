import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export type ReceiptDocument = {
  studio: string;
  contact: string[];
  reference: string;
  paymentDate: string;
  amount: string;
  details: Array<[string, string]>;
  note: string;
};

const ink = rgb(.19, .10, .14);
const burgundy = rgb(.50, 0, .125);
const muted = rgb(.38, .30, .34);
const line = rgb(.90, .85, .87);
const blush = rgb(.985, .95, .962);

function wrap(value: string, font: PDFFont, size: number, max: number) {
  const lines: string[] = [];
  for (const paragraph of value.replace(/\u00a0/g, " ").split(/\r?\n/)) {
    let row = "";
    for (const word of paragraph.trim().split(/\s+/).filter(Boolean)) {
      const next = row ? row + " " + word : word;
      if (font.widthOfTextAtSize(next, size) <= max) { row = next; continue; }
      if (row) lines.push(row);
      row = "";
      for (const char of word) {
        if (font.widthOfTextAtSize(row + char, size) > max) { lines.push(row); row = ""; }
        row += char;
      }
    }
    if (row) lines.push(row);
  }
  return lines;
}

export async function makePaymentReceiptPdf(receipt: ReceiptDocument): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Payment receipt ${receipt.reference}`);
  pdf.setAuthor(receipt.studio);
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  const left = 48, width = 499;
  page.drawRectangle({ x: 0, y: 835, width: 595.28, height: 7, color: burgundy });
  let y = 782;
  function text(value: string, options: { size?: number; font?: PDFFont; color?: typeof ink; x?: number; max?: number; rowHeight?: number } = {}) {
    const { size = 11, font = normal, color = ink, x = left, max = width, rowHeight = size + 5 } = options;
    for (const row of wrap(value, font, size, max)) {
      if (y < 55) throw new Error("Use Print / save PDF for a receipt that needs more space.");
      page.drawText(row, { x, y, size, font, color });
      y -= rowHeight;
    }
  }
  text(receipt.studio, { font: bold, size: 22 });
  for (const contact of receipt.contact) text(contact, { color: muted, size: 10 });
  y -= 22;
  text("Payment receipt", { font: bold, size: 22 });
  text(receipt.reference, { font: bold, size: 13, color: burgundy });
  text(`Payment date: ${receipt.paymentDate}`, { color: muted });
  y -= 13;
  page.drawRectangle({ x: left, y: y - 70, width, height: 84, color: blush });
  y -= 7;
  text("Amount received", { size: 11, rowHeight: 30, font: bold, color: burgundy, x: left + 16, max: width - 32 });
  text(receipt.amount, { size: 25, font: bold, x: left + 16, max: width - 32 });
  y -= 16;
  for (const [label, value] of receipt.details) {
    const rowTop = y;
    text(label, { color: muted, size: 10, max: 122 });
    const labelBottom = y;
    y = rowTop;
    text(value, { size: 11, font: bold, x: left + 138, max: width - 138 });
    y = Math.min(y, labelBottom) - 7;
    page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: .6, color: line });
    y -= 18;
  }
  text(receipt.note, { size: 10, color: muted, rowHeight: 15 });
  return pdf.save();
}
