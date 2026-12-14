// Vonalkód-olvasás fényképről, külső könyvtár nélkül: Code 128 (a cikkszám-címkék szokásos kódja) és EAN-13.
// A kép több vízszintes és függőleges vonalán végigmegy, a sötét/világos sávok szélességéből dekódol, és csak
// ellenőrzőösszeggel helyes eredményt fogad el (rossz olvasás helyett inkább „nem sikerült”).

// Code 128 minták (sáv, köz, sáv, köz, sáv, köz modulszélességek), 0–106; a 106 a záró minta (7 elem).
const C128 =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'
    .split(' ')
    .map(s => [...s].map(Number));

/** Code 128 kódolás (B vagy C készlet) – a tesztekhez és a próbacímkékhez. Modulszélességek sorozata. */
export function encodeCode128(text: string): number[] {
  const digits = /^\d+$/.test(text) && text.length % 2 === 0;
  const vals: number[] = [digits ? 105 : 104];
  if (digits) for (let i = 0; i < text.length; i += 2) vals.push(Number(text.slice(i, i + 2)));
  else for (const ch of text) vals.push(ch.charCodeAt(0) - 32);
  let sum = vals[0];
  for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
  vals.push(sum % 103, 106);
  return vals.flatMap(v => C128[v]);
}

function match(runs: number[], at: number, pats: number[][], modules: number) {
  return matchErr(runs, at, pats, modules)?.p ?? null;
}
function matchErr(runs: number[], at: number, pats: number[][], modules: number): { p: number; err: number } | null {
  const n = pats[0].length;
  if (at + n > runs.length) return null;
  let total = 0;
  for (let i = 0; i < n; i++) total += runs[at + i];
  const unit = total / modules;
  let best = -1,
    bestErr = Infinity;
  for (let p = 0; p < pats.length; p++) {
    if (pats[p].length !== n) continue;
    let err = 0;
    for (let i = 0; i < n; i++) err += Math.abs(runs[at + i] / unit - pats[p][i]);
    if (err < bestErr) {
      bestErr = err;
      best = p;
    }
  }
  return bestErr / n < 0.42 ? { p: best, err: bestErr / n } : null;
}

/**
 * Illesztés él-él távolságokkal (sáv+köz, köz+sáv párok): a fotón a sávok szélesebbnek/keskenyebbnek látszanak
 * (tinta, elmosódás), de a szomszédos elemek összege ettől független – így sokkal megbízhatóbb.
 */
function matchEdges(runs: number[], at: number, pats: number[][], modules: number): { p: number; err: number } | null {
  const n = pats[0].length;
  if (at + n > runs.length) return null;
  let total = 0;
  for (let i = 0; i < n; i++) total += runs[at + i];
  const unit = total / modules;
  let best = -1,
    bestErr = Infinity;
  for (let p = 0; p < pats.length; p++) {
    if (pats[p].length !== n) continue;
    let err = 0;
    for (let i = 0; i < n - 1; i++)
      err += Math.abs((runs[at + i] + runs[at + i + 1]) / unit - (pats[p][i] + pats[p][i + 1]));
    if (err < bestErr) {
      bestErr = err;
      best = p;
    }
  }
  return bestErr / (n - 1) < 0.5 ? { p: best, err: bestErr / (n - 1) } : null;
}
/** Code 128 a sávszélesség-sorozatból (az első elem sötét sáv). */
export function decodeCode128Runs(runs: number[]): string | null {
  const six = C128.slice(0, 106);
  /** Egy jel jelöltjei: a két illesztés (szélesség, él-távolság) legjobbjai – ha eltérnek, mindkettő. */
  const cands = (at: number) => {
    const a = matchErr(runs, at, six, 11),
      b = matchEdges(runs, at, six, 11);
    return [...new Set([a?.p, b?.p].filter((x): x is number => x !== undefined))];
  };
  for (let s = 0; s + 6 < runs.length; s += 2) {
    const start = cands(s).filter(v => v >= 103);
    if (start.length !== 1) continue;
    // a csendes zóna: a start előtti világos sáv legyen széles
    if (s > 0 && runs[s - 1] < (runs.slice(s, s + 6).reduce((x, y) => x + y, 0) / 11) * 4) continue;
    const symbols: number[][] = [];
    let i = s + 6,
      ok = false;
    while (i + 6 <= runs.length && symbols.length < 80) {
      const stop =
        i + 7 <= runs.length ? (matchEdges(runs, i, [C128[106]], 13) ?? matchErr(runs, i, [C128[106]], 13)) : null;
      const c = cands(i);
      const data = Math.min(matchErr(runs, i, six, 11)?.err ?? Infinity, matchEdges(runs, i, six, 11)?.err ?? Infinity);
      if (stop && (!c.length || stop.err < data || i + 13 > runs.length)) {
        ok = true;
        break;
      }
      if (!c.length) break;
      symbols.push(c);
      i += 6;
    }
    if (!ok || symbols.length < 2) continue;
    // a bizonytalan jelek kombinációi közül az ellenőrzőjellel helyes (legfeljebb 4 bizonytalan jel)
    const unsure = symbols.map((c, k) => (c.length > 1 ? k : -1)).filter(k => k >= 0);
    if (unsure.length > 4) continue;
    for (let mask = 0; mask < 1 << unsure.length; mask++) {
      const vals = [
        start[0],
        ...symbols.map((c, k) => c[unsure.includes(k) && mask & (1 << unsure.indexOf(k)) ? 1 : 0]),
      ];
      const out = checked128(vals);
      if (out) return out;
    }
  }
  return null;
}
/** Ellenőrzőjel és karakterkészlet: a start + adatjelek + ellenőrzőjel értékeiből a szöveg (vagy null). */
function checked128(all: number[]): string | null {
  const vals = all.slice(0, -1),
    check = all[all.length - 1];
  if (vals.length < 2 || vals.slice(1).some(v => v >= 103)) return null;
  let sum = vals[0];
  for (let k = 1; k < vals.length; k++) sum += vals[k] * k;
  if (sum % 103 !== check) return null;
  let set: 'A' | 'B' | 'C' = vals[0] === 103 ? 'A' : vals[0] === 104 ? 'B' : 'C',
    out = '';
  for (let k = 1; k < vals.length; k++) {
    const v = vals[k];
    if (set === 'C') {
      if (v < 100) out += String(v).padStart(2, '0');
      else if (v === 100) set = 'B';
      else if (v === 101) set = 'A';
    } else if (v === 99) set = 'C';
    else if (set === 'B' && v === 100) continue;
    else if (set === 'A' && v === 101) continue;
    else if (v === 100) set = 'B';
    else if (v === 101) set = 'A';
    else if (v === 98 || v === 102)
      continue; // váltás egy karakterre / FNC1: a cikkszámoknál nem fordul elő
    else if (set === 'B') out += String.fromCharCode(v + 32);
    else out += v < 64 ? String.fromCharCode(v + 32) : String.fromCharCode(v - 64);
  }
  return out || null;
}
// EAN-13: L-kódok (köz, sáv, köz, sáv); a G-kód a fordítottja, az R-kód (sáv, köz, sáv, köz) azonos szélességű.
const EAN_L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(s =>
  [...s].map(Number),
);
const EAN_G = EAN_L.map(p => [...p].reverse());
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
export function decodeEan13Runs(runs: number[]): string | null {
  for (let s = 0; s + 59 <= runs.length; s += 2) {
    const unit = (runs[s] + runs[s + 1] + runs[s + 2]) / 3;
    if (Math.max(runs[s], runs[s + 1], runs[s + 2]) > unit * 1.6) continue;
    let i = s + 3,
      left = '',
      parity = '';
    for (let d = 0; d < 6; d++) {
      const v = match(runs, i, [...EAN_L, ...EAN_G], 7);
      if (v === null) break;
      left += v % 10;
      parity += v < 10 ? 'L' : 'G';
      i += 4;
    }
    if (left.length < 6) continue;
    i += 5; // középső őrminta
    let right = '';
    for (let d = 0; d < 6; d++) {
      const v = match(runs, i, EAN_L, 7);
      if (v === null) break;
      right += v;
      i += 4;
    }
    if (right.length < 6) continue;
    const first = PARITY.indexOf(parity);
    if (first < 0) continue;
    const code = first + left + right;
    const sum = [...code.slice(0, 12)].reduce((n, c, k) => n + Number(c) * (k % 2 ? 3 : 1), 0);
    if ((10 - (sum % 10)) % 10 === Number(code[12])) return code;
  }
  return null;
}

/** Egy szürkeárnyalatos vonal → sávszélességek (az első sötét sávtól), a vonal saját közép-küszöbével. */
export function lineRuns(gray: ArrayLike<number>, mix = 0.5): number[] {
  let min = 255,
    max = 0;
  for (let i = 0; i < gray.length; i++) {
    if (gray[i] < min) min = gray[i];
    if (gray[i] > max) max = gray[i];
  }
  if (max - min < 40) return [];
  const runs: number[] = [];
  // helyi küszöb: a környező 1/12 képszélesség átlaga és a globális közép keveréke (árnyékos fotóhoz)
  const w = Math.max(8, Math.round(gray.length / 12)),
    mid = (min + max) / 2;
  const pre = new Float64Array(gray.length + 1);
  for (let i = 0; i < gray.length; i++) pre[i + 1] = pre[i] + gray[i];
  let dark: boolean | null = null,
    len = 0;
  for (let i = 0; i < gray.length; i++) {
    const a = Math.max(0, i - w),
      b = Math.min(gray.length, i + w);
    const local = (pre[b] - pre[a]) / (b - a);
    const d = gray[i] < local * (1 - mix) + mid * mix;
    if (dark === null) {
      if (!d) continue;
      dark = true;
      len = 1;
    } else if (d === dark) len++;
    else {
      runs.push(len);
      dark = d;
      len = 1;
    }
  }
  if (len) runs.push(len);
  return runs;
}

export function decodeLine(gray: ArrayLike<number>): string | null {
  // több küszöböléssel próbálkozik (helyi átlag ↔ globális közép), az első ellenőrzött eredmény nyer
  for (const mix of [0.5, 0, 1, 0.25, 0.75]) {
    const runs = lineRuns(gray, mix);
    if (runs.length < 25) continue;
    const rev = [...runs].reverse();
    // a megfordított sorozat első eleme is sötét legyen
    const back = rev.length % 2 ? rev : rev.slice(1);
    const r = decodeCode128Runs(runs) ?? decodeCode128Runs(back) ?? decodeEan13Runs(runs) ?? decodeEan13Runs(back);
    if (r) return r;
  }
  return null;
}

/** Szürkeárnyalatos kép (sorfolytonos) dekódolása: sok vízszintes, majd függőleges vonal. */
export function decodeGray(gray: Uint8ClampedArray | Uint8Array, width: number, height: number): string | null {
  const votes = new Map<string, number>();
  const vote = (s: string | null) => s && votes.set(s, (votes.get(s) ?? 0) + 1);
  for (let k = 1; k < 30; k++)
    vote(
      decodeLine(gray.subarray(Math.floor((height * k) / 30) * width, Math.floor((height * k) / 30) * width + width)),
    );
  if (!votes.size) {
    const col = new Uint8Array(height);
    for (let k = 1; k < 30; k++) {
      const x = Math.floor((width * k) / 30);
      for (let y = 0; y < height; y++) col[y] = gray[y * width + x];
      vote(decodeLine(col));
    }
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** Böngészőben: fotó (File) → vonalkód szöveg, vagy null. */
export async function decodeBarcodeFile(file: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(file);
  try {
    for (const size of [1600, 1000, 2400]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      const w = Math.round(bitmap.width * scale),
        h = Math.round(bitmap.height * scale);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(bitmap, 0, 0, w, h);
      const rgba = ctx.getImageData(0, 0, w, h).data;
      const gray = new Uint8ClampedArray(w * h);
      for (let i = 0, j = 0; i < gray.length; i++, j += 4)
        gray[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114) / 1000;
      const r = decodeGray(gray, w, h);
      if (r) return r;
    }
    return null;
  } finally {
    bitmap.close();
  }
}
