// Sötét téma előállítása a világos stíluslapokból.
//
// Minden színt tartalmazó szabályhoz :root[data-theme='dark'] előtagú párt készít, ahol a világos felületek
// sötétre, a sötét szövegek világosra fordulnak; a telített (gomb-, állapot-, diagram-) színek megmaradnak.
// Kimenet: app/theme-dark.css (generált fájl, kézzel ne szerkeszd).
// Futtatás a stíluslapok módosítása után:  node scripts/build-dark-theme.mjs
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
function loadPostcss() {
  try {
    return require('postcss');
  } catch {
    // pnpm alatt a postcss nem mindig érhető el közvetlenül
    const dir = path.resolve('node_modules/.pnpm');
    const pkg = fs
      .readdirSync(dir)
      .filter(d => d.startsWith('postcss@'))
      .sort()
      .at(-1);
    return require(path.join(dir, pkg, 'node_modules', 'postcss'));
  }
}
const postcss = loadPostcss();
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const inputs = ['app/globals.css', 'app/report-analytics.css', 'app/tool-storage.css'];
const out = 'app/theme-dark.css';
const PREFIX = ":root[data-theme='dark']";
// Kimarad: a már sötét oldalsáv, a TV-nézet és a theme.css-ben tokenekkel újrarajzolt almenük.
const SKIP =
  /\.sidebar|\.nav\b|\.nav-|\.brand|\.site-label|\.avatar|sidebar-bottom|\.tv\b|\.tv-|^html|::selection|\.segmented|\.overview-subnav|\.report-view-nav/;

// ---- színkezelés ----
const NAMED = { white: '#ffffff', black: '#000000' };
const COLOR = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g;
function parse(c) {
  c = NAMED[c] ?? c;
  if (c.startsWith('#')) {
    let h = c.slice(1);
    if (h.length <= 4) h = [...h].map(x => x + x).join('');
    const n = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return [...n, a];
  }
  const p = c.match(/[\d.]+%?/g).map(Number.parseFloat);
  return [p[0], p[1], p[2], p[3] ?? 1];
}
function toHsl([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2;
  if (max === min) return [0, 0, l * 100];
  const d = max - min,
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s * 100, l * 100];
}
const fmt = (h, s, l, a) =>
  a < 1
    ? `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(1)}% / ${+a.toFixed(3)})`
    : `hsl(${h.toFixed(0)} ${s.toFixed(0)}% ${l.toFixed(1)}%)`;

/** role: text (szövegszín) | surface (háttér, keret) | graphic (SVG fill/stroke) */
function mapColor(c, role) {
  const [r, g, b, a] = parse(c);
  let [h, s, l] = toHsl([r, g, b]);
  // A szürkék a program kékes árnyalatát kapják, így a sötét felületek nem fakó szürkék.
  if (s < 10) {
    h = 207;
    s = role === 'text' ? 18 : 28;
  }
  const surface = () => {
    if (l >= 80) return [h, Math.min(s * 0.55, 40), 11 + (100 - l) * 0.8];
    // halvány, alig telített tónusok (keretek, sávok) sötétre; a telített kiemelőszínek maradnak
    if (l >= 55 && s < 35) return [h, s * 0.7, 100 - l];
    return null;
  };
  const text = () => (l < 60 ? [h, Math.min(s, 70), 100 - l * 0.85] : null);
  const next = role === 'text' ? text() : role === 'surface' ? surface() : l >= 80 ? surface() : l < 35 ? text() : null;
  if (!next) return null;
  [h, s, l] = next;
  return fmt(h, s, l, a);
}
function roleOf(prop) {
  if (
    prop === 'color' ||
    prop === 'caret-color' ||
    prop === 'text-decoration-color' ||
    prop === '-webkit-text-fill-color'
  )
    return 'text';
  if (prop === 'fill' || prop === 'stroke') return 'graphic';
  if (/^(background|border|outline)/.test(prop)) return 'surface';
  return null; // box-shadow, accent-color stb. marad
}

// ---- feldolgozás ----
const result = postcss.root();
let rules = 0;
for (const file of inputs) {
  const css = postcss.parse(fs.readFileSync(path.join(root, file), 'utf8'), { from: file });
  result.append(postcss.comment({ text: ` forrás: ${file} ` }));
  css.walkRules(rule => {
    // nyomtatás és animációs kulcskockák kimaradnak
    for (let p = rule.parent; p && p.type !== 'root'; p = p.parent)
      if (p.type === 'atrule' && (/print/.test(p.params) || /keyframes/.test(p.name))) return;
    const selectors = rule.selectors.filter(s => !SKIP.test(s));
    if (!selectors.length) return;
    const decls = [];
    rule.each(d => {
      if (d.type !== 'decl' || d.prop.startsWith('--')) return;
      const role = roleOf(d.prop);
      if (!role) return;
      // Változóval (var(--…)) megadott szín változatlanul ismétlődik, különben az előtagos alapszabály
      // (pl. .button sötét háttere) felülírná a változatot (pl. .button.primary kék hátterét).
      if (/var\(--/.test(d.value) && !COLOR.test(d.value)) {
        COLOR.lastIndex = 0;
        decls.push(postcss.decl({ prop: d.prop, value: d.value, important: d.important }));
        return;
      }
      COLOR.lastIndex = 0;
      if (!COLOR.test(d.value)) return;
      COLOR.lastIndex = 0;
      const value = d.value.replace(COLOR, c => mapColor(c, role) ?? c);
      // A változatlan (telített) színek is ismétlődnek, hogy a sorrend és az elsőbbség megmaradjon.
      decls.push(postcss.decl({ prop: d.prop, value, important: d.important }));
    });
    if (!decls.length) return;
    const dark = postcss.rule({
      selectors: selectors.map(s => (/^:root\b/.test(s) ? s.replace(/^:root/, PREFIX) : `${PREFIX} ${s}`)),
    });
    dark.append(decls);
    // a médialekérdezések megmaradnak
    let target = dark;
    for (let p = rule.parent; p && p.type !== 'root'; p = p.parent) {
      if (p.type === 'atrule') {
        const wrap = postcss.atRule({ name: p.name, params: p.params });
        wrap.append(target);
        target = wrap;
      }
    }
    result.append(target);
    rules++;
  });
}
const header = `/* GENERÁLT FÁJL – ne szerkeszd kézzel. Forrás: scripts/build-dark-theme.mjs\n   Kézi sötét-téma kiegészítések: app/theme.css */\n`;
fs.writeFileSync(path.join(root, out), header + result.toString() + '\n');
console.log(`${out}: ${rules} szabály`);
