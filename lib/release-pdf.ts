import { shiftRosterPDF } from './shift-pdf';
import { plannerDates, snapshotDays, dayLabel } from './planner-calendar';
import { singlePagePDF } from './release-pdf-single';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontData from './fonts/dejavu';
import { arms, weekDays } from './model';
import { planRows } from './planner-rows';
import { releaseLabel, type ReleaseSnapshot } from './releases';
const ink = rgb(0.09, 0.18, 0.26),
  blue = rgb(0.08, 0.38, 0.55),
  line = rgb(0.8, 0.85, 0.89),
  yellow = rgb(1, 0.95, 0.72);
export async function releasePDF(
  s: ReleaseSnapshot,
  size: 'A3' | 'A4' = 'A3',
  separate = true,
  layout: 'one-page' | 'detailed' = 'one-page',
) {
  if (s.kind === 'shifts') return shiftRosterPDF(s, size);
  if (layout === 'one-page') return singlePagePDF(s, size);
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(
    Uint8Array.from(atob(fontData), c => c.charCodeAt(0)),
    { subset: true },
  );
  doc.setTitle(`${releaseLabel(s.kind)} ${s.week} v${s.version}`);
  doc.setAuthor('HD-ROTATECH KFT.');
  const dates = s.kind === 'plan' ? plannerDates(s.week, snapshotDays(s)) : weekDays(s.week);
  const [W, H] = size === 'A3' ? [1190.55, 841.89] : [841.89, 595.28];
  const margin = 26;
  let page: PDFPage,
    y = 0;
  const fontsize = size === 'A3' ? 10 : 8;
  const leading = fontsize * 1.3;
  const labelWidth = size === 'A3' ? 100 : 80;
  const cw = (W - margin * 2 - labelWidth) / dates.length;
  let widths = [labelWidth, ...Array(dates.length).fill(cw)];
  let title = '';
  const wrap = (text: string, width: number) => {
    const lines: string[] = [];
    for (const para of text.split('\n')) {
      let row = '';
      for (const word of para.split(/\s+/)) {
        if (!word) continue;
        let part = word;
        while (font.widthOfTextAtSize(part, fontsize) > width) {
          let n = 1;
          while (n < part.length && font.widthOfTextAtSize(part.slice(0, n + 1), fontsize) <= width) n++;
          if (row) {
            lines.push(row);
            row = '';
          }
          lines.push(part.slice(0, n));
          part = part.slice(n);
        }
        if (row && font.widthOfTextAtSize(row + ' ' + part, fontsize) > width) {
          lines.push(row);
          row = part;
        } else row += (row ? ' ' : '') + part;
      }
      lines.push(row);
    }
    return lines;
  };
  const text = (t: string, x: number, py: number, sz = fontsize, color = ink) =>
    page.drawText(t, { x, y: py, size: sz, font, color });
  const newPage = (section: string) => {
    title = section;
    page = doc.addPage([W, H]);
    page.drawRectangle({ x: 0, y: H - 76, width: W, height: 76, color: ink });
    text('HD-ROTATECH  |  ' + releaseLabel(s.kind), margin, H - 28, 18, rgb(1, 1, 1));
    text(`${s.week} - ${dates.at(-1)}  |  ${section}`, margin, H - 49, 11, rgb(0.8, 0.9, 1));
    text(
      `${s.preview ? 'ELŐNÉZET - NINCS KIADVA' : 'KIADOTT'} · v${s.version} · ${new Date(s.createdAt).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' })}`,
      margin,
      H - 64,
      8,
      rgb(0.8, 0.9, 1),
    );
    y = H - 93;
  };
  const header = (labels: string[]) => {
    let x = margin;
    for (let i = 0; i < labels.length; i++) {
      page.drawRectangle({
        x,
        y: y - 28,
        width: widths[i],
        height: 28,
        color: rgb(0.9, 0.94, 0.97),
        borderColor: line,
        borderWidth: 0.5,
      });
      const headerLines = wrap(labels[i], widths[i] - 10);
      headerLines.forEach((l, j) => text(l, x + 5, y - 10 - j * leading, fontsize, blue));
      x += widths[i];
    }
    y -= 28;
  };
  const headers = [
    s.kind === 'plan' ? 'Gép / kar' : 'Terület / műszak',
    ...dates.map((d, i) => dayLabel(d) + ' · ' + d.slice(5).replace('-', '.')),
  ];
  const row = (cells: string[], highlights: boolean[] = [], labels = headers) => {
    const lines = cells.map((c, i) => wrap(c, widths[i] - 10));
    let offset = 0;
    const total = Math.max(...lines.map(l => l.length));
    while (offset < total) {
      const available = Math.floor((y - 48 - 12) / leading);
      if (available < 2) {
        newPage(title + ' (folytatás)');
        header(labels);
        continue;
      }
      const take = Math.min(total - offset, available);
      const h = Math.max(30, take * leading + 12);
      let x = margin;
      for (let i = 0; i < cells.length; i++) {
        page.drawRectangle({
          x,
          y: y - h,
          width: widths[i],
          height: h,
          color: highlights[i] ? yellow : rgb(1, 1, 1),
          borderColor: line,
          borderWidth: 0.5,
        });
        lines[i].slice(offset, offset + take).forEach((l, j) => text(l, x + 5, y - 10 - fontsize - j * leading));
        x += widths[i];
      }
      y -= h;
      offset += take;
      if (offset < total) {
        newPage(title + ' (folytatás)');
        header(labels);
      }
    }
  };
  if (s.kind === 'plan') {
    const groups = separate ? ['Ferry', 'Orex', 'RisingSun'] : ['Összes gép'];
    for (const group of groups) {
      newPage(group);
      header(headers);
      for (const a of arms.filter(a => group === 'Összes gép' || a.machine === group)) {
        const layout = planRows(s.plans, dates, a.id);
        for (let r = 0; r < layout.count; r++) {
          const ps = dates.map(d =>
            s.plans.find(p => p.date === d && p.arm === a.id && layout.positions.get(p.id) === r),
          );
          if (!ps.some(Boolean) && r > 0) continue;
          row(
            [
              a.id + '\n' + (r ? `${r + 1}. szerszámhely` : a.shape),
              ...ps.map(p =>
                p
                  ? `${p.change ? 'CSERE\n' : ''}${p.product}${p.sku ? '\nCikkszám: ' + p.sku : ''}${p.mold ? '\nSzerszám: ' + p.mold : ''}\n${p.side}${p.qty !== null ? ' · ' + p.qty + ' db' : ''}${p.note ? '\n' + p.note : ''}`
                  : '-',
              ),
            ],
            [false, ...ps.map(p => !!p?.change)],
          );
        }
      }
    }
    widths = [labelWidth, ...Array(7).fill((W - margin * 2 - labelWidth) / 7)];
    newPage('Forma-előkészítési feladatlista');
    const prepHeaders = ['Nap / kar', 'Termék', 'Szerszám', 'Oldal', 'Feladat', 'Megjegyzés', 'Állapot', 'Csere'];
    header(prepHeaders);
    const changes = s.plans
      .filter(p => p.change && dates.includes(p.date))
      .sort((a, b) => a.date.localeCompare(b.date) || a.arm.localeCompare(b.arm));
    if (!changes.length) row(['Nincs tervezett csere', '', '', '', '', '', '', ''], [], prepHeaders);
    for (const p of changes)
      row(
        [
          p.date + '\n' + p.arm,
          p.product,
          p.mold || '-',
          p.side,
          'Forma előkészítése',
          p.note || '-',
          p.prep || 'Előkészítendő',
          p.done ? 'Elvégezve' : 'Tervezett',
        ],
        [],
        prepHeaders,
      );
  } else {
    const areas = [...new Set(s.shifts.map(p => p.area))].sort();
    for (const group of separate ? areas : ['Összes terület']) {
      newPage(group);
      header(headers);
      for (const area of areas.filter(a => group === 'Összes terület' || a === group))
        for (const shift of ['Délelőtt', 'Délután'])
          row([
            area + '\n' + shift,
            ...dates.map(
              d =>
                s.shifts
                  .filter(p => p.date === d && p.area === area && p.shift === shift)
                  .map(p => p.name + (p.status === 'Beosztva' ? '' : ` (${p.status})`))
                  .join('\n') || '-',
            ),
          ]);
    }
    if (!areas.length) {
      newPage('Beosztás');
      header(headers);
      row(['Nincs beosztás', '', '', '', '', '', '', '']);
    }
  }
  if (s.changes.length) {
    newPage('Változások az előző kiadáshoz képest');
    const chunks = s.changes.flatMap(c => wrap(c, W - margin * 2));
    for (const l of chunks) {
      if (y < 50) newPage('Változások (folytatás)');
      text(l, margin, y - fontsize);
      y -= leading + 3;
    }
  }
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawText(`HD-ROTATECH · ${s.week} · v${s.version} · ${i + 1}/${pages.length}`, {
      x: margin,
      y: 20,
      size: 8,
      font,
      color: blue,
    });
  });
  return doc.save();
}
