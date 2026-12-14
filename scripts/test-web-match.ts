// Termékképek név szerint a weboldalakról: sitemap-feldolgozás (UNAS, Shoprenter/WordPress), hasonlóság, legjobb találat.
import assert from 'node:assert/strict';
import { bestWebMatch, ogImage, parseSitemapUrls, parseUnasSitemap, parseWeight, similarity, tokens } from '../lib/web-match';

assert.deepEqual(tokens('TEST DN 600 fedél, 2,5 m3-es'), ['dn600', 'fedel', '2.5m3']);
assert.deepEqual(tokens('1024X524X620 BORDÁS KÁBELAKNA'), ['1024x524x620', 'bordas', 'kabelakna']);

const unas = parseUnasSitemap(
  `<urlset><url><loc>https://www.tartalydepo.hu/szennyviztartaly1m3</loc>
  <image:image><image:loc>https://www.tartalydepo.hu/img/8335/301050100/440x440,r/301050100.jpg?time=1</image:loc><image:title><![CDATA[Szennyvíz gyűjtő tartály, 1m3-es]]></image:title></image:image></url>
  <url><loc>https://www.tartalydepo.hu/kapcsolat</loc></url></urlset>`,
  'www.tartalydepo.hu',
);
assert.deepEqual(unas, [
  {
    site: 'www.tartalydepo.hu',
    url: 'https://www.tartalydepo.hu/szennyviztartaly1m3',
    title: 'Szennyvíz gyűjtő tartály, 1m3-es',
    image: 'https://www.tartalydepo.hu/img/8335/301050100/301050100.jpg',
    sku: '301050100',
  },
]);
const sr = parseSitemapUrls(
  `<urlset><url><loc>https://nagytartaly.hu</loc></url><url><loc>https://nagytartaly.hu/dn1000-vizoraakna-lepesallo-fedellel</loc></url>
   <url><loc>https://nagytartaly.hu/tartalyazonnal-589</loc></url><url><loc>https://nagytartaly.hu/hd-tank-2400-8m3-foldalatti-583</loc></url></urlset>`,
  'nagytartaly.hu',
);
assert.deepEqual(sr.map(e => e.title), ['dn1000 vizoraakna lepesallo fedellel', 'hd tank 2400 8m3 foldalatti'], 'nyitólap és testvéroldal kimarad');

// hasonlóság: azonos méret + szó → biztos; csak méret egyezik → nincs; eltérő méret → nem biztos
assert.equal(similarity('DN1000 VÍZÓRAAKNA FEDÉL', 'dn1000 vizoraakna lepesallo fedellel').sure, true);
assert.equal(similarity('DN600 FEDÉL LAPOS', 'Előszűrő DN 600 kivitelben').score, 0, 'csak a méret egyezik');
const s = similarity('1M3 Állóhengeres tartály', '1m3-es állóhengeres tartály 10 cm nyakmagassággal');
assert.ok(s.score >= 0.45 && !s.sure, 'bizonytalan: plusz méret a címben');
assert.equal(similarity('DN800 FEDÉL', 'DN 700 fedél').score, 0, 'eltérő méret');

// legjobb találat: cikkszám (2→3) a legerősebb, utána név
const entries = [...unas, ...sr];
assert.equal(bestWebMatch({ name: 'akármi', sku: '201050100' }, entries)!.entry.sku, '301050100');
const m = bestWebMatch({ name: 'TEST DN1000 vízóraakna fedéllel', sku: '' }, entries)!;
assert.equal(m.entry.url, 'https://nagytartaly.hu/dn1000-vizoraakna-lepesallo-fedellel');
assert.equal(bestWebMatch({ name: 'Szélső műanyag orr (bal)', sku: '' }, entries), null);
assert.equal(
  ogImage('<meta property="og:image" content="https://x.hu/a.jpg?v=1&amp;w=2" />'),
  'https://x.hu/a.jpg?v=1&w=2',
);

// tömeg a termékoldalról (UNAS, Shoprenter, leírás); ár nem keveredik bele
assert.equal(parseWeight('<div class="data__item-title col-5">Tömeg</div>\n <div class="data__item-value col-7 text-right">130 kg/db</div>'), 130);
assert.equal(parseWeight('<td>Tömeg</td>\n<td><strong>235 kg</strong></td>'), 235);
assert.equal(parseWeight('<p>A tartály tömege: kb. 42,5 kg, ára 42 291 Ft</p>'), null, 'a „tömege” nem címke');
assert.equal(parseWeight('<br />tömeg: kb. 130 kg<br />'), 130);
assert.equal(parseWeight('<span>42 291 Ft</span>'), null);
console.log('web match ok');
