// Tárhely-matricák nyomtatása 90 × 25 mm-es címkére: Code 128 vonalkód (a PDA ezt olvassa be) és a tárhely neve.
// A nyomtatót a böngésző nyomtatási ablaka kínálja fel (pl. a címkenyomtató); egy matrica = egy 90 × 25 mm-es oldal.
import { encodeCode128 } from '../lib/barcode';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Code 128 SVG (10 modulnyi csendes zónával), a szélességet a címke adja. */
export function barcodeSvg(text: string) {
  const mods = encodeCode128(text);
  const total = mods.reduce((a, b) => a + b, 0) + 20;
  let x = 10,
    bars = '';
  mods.forEach((w, i) => {
    if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${w}" height="40"/>`;
    x += w;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} 40" preserveAspectRatio="none">${bars}</svg>`;
}

/**
 * Nyomtatható dokumentum. separate: tárhelyenként 2 matrica (1. vonalkód, 2. a tárhely neve nagy betűvel);
 * különben 1 matrica vonalkóddal és alatta a névvel.
 */
export function labelsHtml(codes: string[], separate: boolean) {
  const pages = codes.flatMap(c =>
    separate
      ? [
          `<div class="l"><div class="bc">${barcodeSvg(c)}</div><div class="t">${esc(c)}</div></div>`,
          `<div class="l"><div class="big">${esc(c)}</div></div>`,
        ]
      : [`<div class="l"><div class="bc">${barcodeSvg(c)}</div><div class="t">${esc(c)}</div></div>`],
  );
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Tárhely-matricák</title><style>
@page { size: 90mm 25mm; margin: 0; }
* { box-sizing: border-box; margin: 0; }
body { font-family: Arial, Helvetica, sans-serif; }
.l { width: 90mm; height: 25mm; padding: 1.5mm 4mm; display: flex; flex-direction: column; justify-content: center; align-items: center; page-break-after: always; break-after: page; overflow: hidden; }
.bc { width: 82mm; height: 16mm; }
.bc svg { width: 100%; height: 100%; display: block; }
.t { font-size: 10pt; font-weight: 700; letter-spacing: 1px; margin-top: 0.8mm; }
.big { font-size: 34pt; font-weight: 800; letter-spacing: 2px; white-space: nowrap; }
</style></head><body>${pages.join('')}</body></html>`;
}

/** Rejtett keretben nyomtat: a böngésző nyomtatási ablakában választható a nyomtató és a példányszám. */
export function printLabels(codes: string[], separate: boolean) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  document.body.appendChild(frame);
  const doc = frame.contentWindow!.document;
  doc.open();
  doc.write(labelsHtml(codes, separate));
  doc.close();
  setTimeout(() => {
    frame.contentWindow!.focus();
    frame.contentWindow!.print();
    setTimeout(() => frame.remove(), 60_000);
  }, 200);
}
