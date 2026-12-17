// „Ki mióta dolgozik a Rotatechnél” PDF: A4 álló, fényképpel, a legrégebbi elöl (Műszak és személyzet → Ki mióta).
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontData from './fonts/dejavu';
import boldData from './fonts/dejavu-bold';
import { seniorityList, tenureText } from './employee-directory';
import { employeeKey } from './employees';
import type { State } from './model';

export async function seniorityPDF(
  state: State,
  today: string,
  extra: string[] = [],
  loadPhoto?: (key: string) => Promise<{ bytes: Uint8Array; type: string } | undefined>,
) {
  const rows = seniorityList(state, today, extra);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(
      Uint8Array.from(atob(fontData), c => c.charCodeAt(0)),
      { subset: true },
    ),
    bold = await doc.embedFont(
      Uint8Array.from(atob(boldData), c => c.charCodeAt(0)),
      { subset: true },
    );
  doc.setTitle('HD-Rotatech · Ki mióta dolgozik nálunk');
  doc.setAuthor('HD-Rotatech Kft.');
  const ink = rgb(0.1, 0.25, 0.34),
    muted = rgb(0.39, 0.51, 0.58),
    line = rgb(0.85, 0.9, 0.93),
    fit = (text: string, font: PDFFont, size: number, width: number) => {
      if (font.widthOfTextAtSize(text, size) <= width) return text;
      let out = text;
      while (out.length && font.widthOfTextAtSize(out + '…', size) > width) out = out.slice(0, -1);
      return out + '…';
    };
  const W = 595.28,
    H = 841.89,
    M = 36,
    rowH = 38,
    cols = { no: M, photo: M + 26, name: M + 66, role: M + 250, joined: M + 390, tenure: M + 455 };
  let page: PDFPage | undefined,
    y = 0,
    pageNo = 0;
  const newPage = () => {
    page = doc.addPage([W, H]);
    pageNo++;
    y = H - M;
    if (pageNo === 1) {
      page.drawText('HD-ROTATECH · KI MIÓTA DOLGOZIK NÁLUNK', { x: M, y: y - 14, size: 16, font: bold, color: ink });
      page.drawText(`Készült: ${today}  |  ${rows.length} aktív kolléga  |  a legrégebbi elöl`, {
        x: M,
        y: y - 32,
        size: 9,
        font: regular,
        color: muted,
      });
      y -= 52;
    }
    for (const [x, t] of [
      [cols.no, '#'],
      [cols.name, 'Név'],
      [cols.role, 'Munkakör'],
      [cols.joined, 'Belépés'],
      [cols.tenure, 'Nálunk'],
    ] as const)
      page.drawText(t, { x, y: y - 10, size: 8.5, font: bold, color: muted });
    page.drawText(String(pageNo), { x: W - M - 10, y: M - 20, size: 8, font: regular, color: muted });
    y -= 16;
  };
  for (const [i, r] of rows.entries()) {
    if (!page || y - rowH < M) newPage();
    const p = page!,
      mid = y - rowH / 2 - 3;
    let image: PDFImage | undefined;
    if (loadPhoto)
      try {
        const photo = await loadPhoto(employeeKey(r.name));
        if (photo)
          image =
            photo.type === 'image/jpeg'
              ? await doc.embedJpg(photo.bytes)
              : photo.type === 'image/png'
                ? await doc.embedPng(photo.bytes)
                : undefined;
      } catch {
        /* hiányzó vagy sérült kép miatt ne álljon le a lista */
      }
    p.drawText(String(i + 1), { x: cols.no, y: mid, size: 9, font: regular, color: muted });
    if (image) p.drawImage(image, { x: cols.photo, y: y - rowH + 3, width: 32, height: 32 });
    else p.drawRectangle({ x: cols.photo, y: y - rowH + 3, width: 32, height: 32, color: line });
    p.drawText(fit(r.name, bold, 10, cols.role - cols.name - 8), {
      x: cols.name,
      y: mid,
      size: 10,
      font: bold,
      color: ink,
    });
    p.drawText(fit(r.role, regular, 9, cols.joined - cols.role - 8), {
      x: cols.role,
      y: mid,
      size: 9,
      font: regular,
      color: ink,
    });
    p.drawText(r.joined ? r.joined + (r.fromProfile ? '' : '*') : '–', {
      x: cols.joined,
      y: mid,
      size: 9,
      font: regular,
      color: r.fromProfile ? ink : muted,
    });
    p.drawText(tenureText(r), { x: cols.tenure, y: mid, size: 9, font: bold, color: ink });
    p.drawLine({ start: { x: M, y: y - rowH }, end: { x: W - M, y: y - rowH }, thickness: 0.5, color: line });
    y -= rowH;
  }
  if (!page) newPage();
  if (rows.some(r => r.joined && !r.fromProfile))
    page!.drawText('* Az adatlapon nincs belépés; az első beosztott nap.', {
      x: M,
      y: Math.max(M - 20, y - 16),
      size: 8,
      font: regular,
      color: muted,
    });
  return doc.save();
}
