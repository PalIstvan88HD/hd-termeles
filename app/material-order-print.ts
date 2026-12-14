// Alapanyagrendelés nyomtatása / PDF (Terméklekérdezés · Alapanyag): külön ablakban, a böngésző „Mentés PDF-ként”
// lehetőségével. Színenként: rendelt és gyártandó darabok töltetigénye, készlet, különbözet; alapanyagok; tételek.
import type { State } from '../lib/model';
import { materialOrderReport, swatchHex } from '../lib/material-lookup';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const fmt = (n: number) => n.toLocaleString('hu-HU', { maximumFractionDigits: 0 });
const signed = (n: number) => `<td class="num ${n < 0 ? 'short' : 'ok'}">${n > 0 ? '+' : ''}${fmt(n)}</td>`;
const dot = (c: string) => `<span class="dot" style="background:${swatchHex[c] ?? 'transparent'}"></span>`;

export function materialOrderHtml(data: State, today: string) {
  const { date, colors } = materialOrderReport(data);
  const missing = [...new Set(colors.flatMap(c => c.missing))];
  const summary = colors
    .map(
      c => `<tr><td>${dot(c.color)} ${esc(c.color)}</td><td class="num">${fmt(c.ordered)}</td><td class="num">${fmt(c.toMake)}</td>` +
        `<td class="num">${fmt(c.stock)}</td>${signed(c.stock - c.ordered)}${signed(c.stock - c.toMake)}` +
        `<td class="num"><b>${c.toMake > c.stock ? fmt(c.toMake - c.stock) : '—'}</b></td></tr>`,
    )
    .join('');
  const detail = colors
    .map(c => {
      const mats = c.materials.length
        ? `<table><thead><tr><th>Alapanyag</th><th>Cikkszám</th><th class="num">Készlet kg</th></tr></thead><tbody>` +
          c.materials.map(m => `<tr><td>${esc(m.name)}</td><td>${esc(m.sku)}</td><td class="num">${m.kg == null ? '—' : fmt(m.kg)}</td></tr>`).join('') +
          `</tbody></table>`
        : '<p class="note">Nincs ilyen színű alapanyag a készletlistában.</p>';
      const lines = c.lines.length
        ? `<table><thead><tr><th>Termék</th><th class="num">Töltet kg/db</th><th class="num">Rendelt db</th><th class="num">Kész db</th>` +
          `<th class="num">Gyártandó db</th><th class="num">Rendelt kg</th><th class="num">Gyártandó kg</th></tr></thead><tbody>` +
          c.lines
            .map(l => {
              const kg = l.kg[c.color], make = l.toMake ?? l.ordered;
              return `<tr><td>${esc(l.name)}</td><td class="num">${kg.toLocaleString('hu-HU')}</td><td class="num">${fmt(l.ordered)}</td>` +
                `<td class="num">${l.stock == null ? '—' : fmt(l.stock)}</td><td class="num">${fmt(make)}${l.toMake == null ? '*' : ''}</td>` +
                `<td class="num">${fmt(l.ordered * kg)}</td><td class="num">${fmt(make * kg)}</td></tr>`;
            })
            .join('') +
          `</tbody><tfoot><tr><th colspan="5">Összesen</th><th class="num">${fmt(c.ordered)}</th><th class="num">${fmt(c.toMake)}</th></tr></tfoot></table>` +
          (c.noStock ? `<p class="note">* nincs készletadat: a gyártandó a teljes rendelt mennyiség (${c.noStock} tétel).</p>` : '')
        : '<p class="note">Nincs ilyen színű töltetű rendelt tétel.</p>';
      return `<section><h2>${dot(c.color)} ${esc(c.color)}</h2>${mats}${lines}</section>`;
    })
    .join('');
  return `<!doctype html><html lang="hu"><head><meta charset="utf-8"><title>Alapanyagrendelés ${esc(today)}</title><style>
body{font:12px/1.4 system-ui,Segoe UI,Arial,sans-serif;color:#111;margin:16mm 12mm}
h1{font-size:18px;margin:0 0 2px}h2{font-size:14px;margin:18px 0 6px}
table{width:100%;border-collapse:collapse;margin:6px 0}th,td{border-bottom:1px solid #ccc;padding:3px 6px;text-align:left}
th{background:#f1f1f1}.num{text-align:right;white-space:nowrap}.short{color:#c0262d;font-weight:600}.ok{color:#1d7a46}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid #888;vertical-align:middle}
.note{color:#555;font-size:11px;margin:4px 0}section{break-inside:avoid-page}
@media print{body{margin:0}section{break-before:auto}}
</style></head><body>
<h1>Alapanyagrendelés – töltetigény és készlet</h1>
<p class="note">Készült: ${esc(today)} · alapanyagkészlet: ${esc(date || 'nincs betöltve')} · rendelések: ${esc(data.manufacturing?.orders?.name ?? 'nincs betöltve')}</p>
<table><thead><tr><th>Szín</th><th class="num">Rendelthez kell kg</th><th class="num">Gyártandóhoz kell kg</th><th class="num">Készlet kg</th>
<th class="num">Különbözet a rendelthez</th><th class="num">Különbözet a gyártandóhoz</th><th class="num">Rendelni kell kg</th></tr></thead><tbody>${summary}</tbody></table>
<p class="note">Kell = darab × a termék ilyen színű töltete (Terméklekérdezés → Szerkesztés → Töltet). Gyártandó = rendelt − Kész (rendelés-Excel Munka1), ennek híján a SharePoint-készlet.
Különbözet = készlet − igény: negatív (piros) = hiány. Rendelni kell = gyártandóhoz kell − készlet.</p>
${missing.length ? `<p class="note"><b>Töltet nélküli termékek (${missing.length}), ezek igénye nincs benne:</b> ${missing.map(esc).join(' · ')}</p>` : ''}
${detail}
</body></html>`;
}

/** Új ablakban megnyitja és nyomtatásra kínálja (PDF: „Mentés PDF-ként”). */
export function printMaterialOrder(data: State, today: string) {
  const w = window.open('', '_blank');
  if (!w) throw Error('A böngésző letiltotta az új ablakot. Engedélyezd a felugró ablakot ehhez az oldalhoz.');
  w.document.write(materialOrderHtml(data, today));
  w.document.close();
  w.focus();
  w.setTimeout(() => w.print(), 300);
}
