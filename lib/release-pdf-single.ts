import { plannerDates, snapshotDays, dayLabel } from './planner-calendar';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontData from './fonts/dejavu';
import { arms, weekDays } from './model';
import { planRows } from './planner-rows';
import { releaseLabel, type ReleaseSnapshot } from './releases';
export async function singlePagePDF(s: ReleaseSnapshot, size: 'A3' | 'A4') {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(
    Uint8Array.from(atob(fontData), c => c.charCodeAt(0)),
    { subset: true },
  );
  doc.setTitle(`${releaseLabel(s.kind)} ${s.week} v${s.version} - egyoldalas`);
  doc.setAuthor('HD-ROTATECH KFT.');
  const dates = s.kind === 'plan' ? plannerDates(s.week, snapshotDays(s)) : weekDays(s.week);
  const [W, H] = size === 'A3' ? [1190.55, 841.89] : [841.89, 595.28],
    margin = 18,
    labelW = size === 'A3' ? 84 : 65,
    cw = (W - margin * 2 - labelW) / dates.length;
  const widths = [labelW, ...Array(dates.length).fill(cw)];
  const rows: { cells: string[]; yellow: boolean[] }[] = [];
  if (s.kind === 'plan') {
    for (const arm of arms) {
      const layout = planRows(s.plans, dates, arm.id);
      for (let row = 0; row < layout.count; row++) {
        const ps = dates.map(d =>
          s.plans.find(p => p.date === d && p.arm === arm.id && layout.positions.get(p.id) === row),
        );
        if (row && !ps.some(Boolean)) continue;
        rows.push({
          cells: [
            arm.id + (row ? '\n' + (row + 1) + '. hely' : ''),
            ...ps.map(p =>
              p
                ? `${p.change ? 'CSERE · ' : ''}${p.product}${p.sku ? '\n' + p.sku : ''}${p.mold ? '\n' + p.mold : ''}\n${p.side}${p.qty !== null ? ' · ' + p.qty + ' db' : ''}`
                : '-',
            ),
          ],
          yellow: [false, ...ps.map(p => !!p?.change)],
        });
      }
    }
  } else {
    const areas = [...new Set(s.shifts.map(p => p.area))].sort();
    for (const area of areas)
      for (const shift of ['Délelőtt', 'Délután'])
        rows.push({
          cells: [
            area + '\n' + shift,
            ...dates.map(
              d =>
                s.shifts
                  .filter(p => p.date === d && p.area === area && p.shift === shift)
                  .map(p => p.name + (p.status === 'Beosztva' ? '' : ' (' + p.status + ')'))
                  .join('\n') || '-',
            ),
          ],
          yellow: [],
        });
  }
  if (!rows.length) rows.push({ cells: ['Nincs terv', ...dates.map(() => '')], yellow: [] });
  const wrap = (value: string, width: number, fs: number) => {
    const result: string[] = [];
    for (const paragraph of value.split('\n')) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        let rest = word;
        if (line && font.widthOfTextAtSize(line + ' ' + rest, fs) > width) {
          result.push(line);
          line = '';
        }
        while (font.widthOfTextAtSize(rest, fs) > width) {
          let n = 1;
          while (n < rest.length && font.widthOfTextAtSize(rest.slice(0, n + 1), fs) <= width) n++;
          result.push(rest.slice(0, n));
          rest = rest.slice(n);
        }
        line += (line ? ' ' : '') + rest;
      }
      result.push(line);
    }
    return result;
  };
  let fs = size === 'A3' ? 10 : 8;
  const available = H - 110;
  let wrapped: string[][][] = [],
    heights: number[] = [];
  for (let attempt = 0; attempt < 180; attempt++) {
    const pad = fs * 0.5;
    wrapped = rows.map(row => row.cells.map((cell, i) => wrap(cell, widths[i] - pad * 2, fs)));
    heights = wrapped.map(cells => Math.max(2, ...cells.map(cell => cell.length)) * fs * 1.18 + pad * 2);
    if (heights.reduce((a, b) => a + b, 0) <= available) break;
    fs *= 0.94;
  }
  const page = doc.addPage([W, H]);
  const ink = rgb(0.09, 0.18, 0.26),
    blue = rgb(0.08, 0.38, 0.55),
    line = rgb(0.75, 0.81, 0.86);
  page.drawRectangle({ x: 0, y: H - 57, width: W, height: 57, color: ink });
  page.drawText('HD-ROTATECH  |  ' + releaseLabel(s.kind) + ' - heti terv 1 lapon', {
    x: margin,
    y: H - 23,
    size: 15,
    font,
    color: rgb(1, 1, 1),
  });
  page.drawText(
    `${s.week} - ${dates.at(-1)} · ${s.preview ? 'ELŐNÉZET - NINCS KIADVA' : 'KIADOTT'} · v${s.version} · ${new Date(s.createdAt).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' })}`,
    { x: margin, y: H - 43, size: 8, font, color: rgb(0.8, 0.9, 1) },
  );
  let y = H - 67;
  const headers = [
    s.kind === 'plan' ? 'Gép / kar' : 'Terület / műszak',
    ...dates.map((d, i) => dayLabel(d) + ' · ' + d.slice(5).replace('-', '.')),
  ];
  let x = margin;
  headers.forEach((h, i) => {
    page.drawRectangle({
      x,
      y: y - 22,
      width: widths[i],
      height: 22,
      color: rgb(0.89, 0.93, 0.96),
      borderColor: line,
      borderWidth: 0.4,
    });
    const lines = wrap(h, widths[i] - 6, 7);
    lines.forEach((t, j) => page.drawText(t, { x: x + 3, y: y - 8 - j * 8, size: 7, font, color: blue }));
    x += widths[i];
  });
  y -= 22;
  const total = heights.reduce((a, b) => a + b, 0),
    extra = Math.max(0, available - total) / rows.length;
  rows.forEach((row, ri) => {
    const h = heights[ri] + extra;
    let x = margin;
    row.cells.forEach((_, ci) => {
      page.drawRectangle({
        x,
        y: y - h,
        width: widths[ci],
        height: h,
        color: row.yellow[ci] ? rgb(1, 0.95, 0.69) : ci === 0 ? rgb(0.95, 0.97, 0.99) : rgb(1, 1, 1),
        borderColor: line,
        borderWidth: 0.35,
      });
      wrapped[ri][ci].forEach((t, li) =>
        page.drawText(t, { x: x + fs * 0.5, y: y - fs * 0.5 - fs - li * fs * 1.18, size: fs, font, color: ink }),
      );
      x += widths[ci];
    });
    y -= h;
  });
  page.drawText(
    `${s.week} · v${s.version} · 1/1 · Sárga / CSERE: szerszámcsere. Megjegyzések és előkészítési lista: a részletes PDF-ben.`,
    { x: margin, y: 10, size: 6.5, font, color: blue },
  );
  return doc.save();
}
