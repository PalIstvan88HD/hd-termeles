import { PDFDocument, rgb, type PDFFont } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontData from './fonts/dejavu';
import boldData from './fonts/dejavu-bold';
export type TableCell = { text: string; bold?: boolean; background?: string };
export type TableSection = { heading?: string; headers: string[]; weights: number[]; rows: TableCell[][] };
export type TablePDF = TableSection & {
  title: string;
  subtitle: string;
  footer: string;
  fontSize?: number;
  orientation?: 'portrait' | 'landscape';
  sections?: TableSection[];
};
export async function onePageTablePDF(table: TablePDF) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(
      Uint8Array.from(atob(fontData), c => c.charCodeAt(0)),
      { subset: true },
    ),
    bold = await doc.embedFont(
      Uint8Array.from(atob(boldData), c => c.charCodeAt(0)),
      { subset: true },
    );
  const [W, H] = table.orientation === 'portrait' ? [595.28, 841.89] : [841.89, 595.28],
    margin = 18,
    top = H - 65,
    bottom = 32,
    width = W - 2 * margin,
    ink = rgb(0.1, 0.22, 0.31),
    line = rgb(0.75, 0.81, 0.87),
    sections = table.sections ?? [table],
    gap = 18,
    sectionHeight = (top - bottom - gap * (sections.length - 1)) / sections.length;
  const color = (hex: string) =>
    rgb(parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255);
  function wrap(text: string, w: number, size: number, f: PDFFont) {
    const result: string[] = [];
    for (const para of text.split('\n')) {
      let current = '';
      for (let word of para.split(/\s+/).filter(Boolean)) {
        if (current && f.widthOfTextAtSize(current + ' ' + word, size) > w) {
          result.push(current);
          current = '';
        }
        while (f.widthOfTextAtSize(word, size) > w) {
          let n = 1;
          while (n < word.length && f.widthOfTextAtSize(word.slice(0, n + 1), size) <= w) n++;
          result.push(word.slice(0, n));
          word = word.slice(n);
        }
        current += (current ? ' ' : '') + word;
      }
      result.push(current);
    }
    return result;
  }
  const prepared = sections.map(section => {
    const total = section.weights.reduce((a, b) => a + b, 0);
    return {
      ...section,
      widths: section.weights.map(w => (width * w) / total),
      cells: [section.headers.map(text => ({ text, bold: true, background: '#e5edf5' })), ...section.rows],
    };
  });
  const measure = (section: (typeof prepared)[number], size: number) => {
    const padding = size * 0.65;
    return section.cells.map(row => {
      const lines = row.map((c, i) => wrap(c.text, section.widths[i] - padding * 2, size, c.bold ? bold : font));
      return { lines, height: Math.max(1, ...lines.map(l => l.length)) * size * 1.18 + padding * 2 };
    });
  };
  // Both full tables share a readable font and fit inside their own half-page.
  let low = 0.1,
    high = table.fontSize ?? 9;
  for (let attempt = 0; attempt < 24; attempt++) {
    const size = (low + high) / 2;
    if (
      prepared.every(
        section =>
          measure(section, size).reduce((n, r) => n + r.height, 0) <= sectionHeight - (section.heading ? 20 : 0),
      )
    )
      low = size;
    else high = size;
  }
  const fs = low,
    pad = fs * 0.65,
    page = doc.addPage([W, H]);
  doc.setTitle(table.title);
  page.drawText(table.title, { x: margin, y: H - 25, size: 15, font: bold, color: ink });
  page.drawText(table.subtitle, { x: margin, y: H - 43, size: 8, font, color: ink });
  prepared.forEach((section, index) => {
    let y = top - index * (sectionHeight + gap);
    if (section.heading) {
      page.drawText(section.heading, { x: margin, y: y - 11, size: 11, font: bold, color: ink });
      y -= 20;
    }
    const layout = measure(section, fs);
    section.cells.forEach((row, r) => {
      let x = margin;
      row.forEach((c, i) => {
        page.drawRectangle({
          x,
          y: y - layout[r].height,
          width: section.widths[i],
          height: layout[r].height,
          color: color(c.background ?? '#ffffff'),
          borderColor: line,
          borderWidth: 0.35,
        });
        layout[r].lines[i].forEach((t, j) =>
          page.drawText(t, {
            x: x + pad,
            y: y - pad - fs - j * fs * 1.18,
            size: fs,
            font: c.bold ? bold : font,
            color: ink,
          }),
        );
        x += section.widths[i];
      });
      y -= layout[r].height;
    });
  });
  page.drawText(table.footer, { x: margin, y: 16, size: 7, font, color: ink });
  return doc.save();
}
