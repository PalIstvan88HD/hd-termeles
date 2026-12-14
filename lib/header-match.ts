// Rugalmas fejléc-keresés az importálókhoz: a fejléceket ékezet, írásjel és szóköz nélkül hasonlítjuk össze,
// és ha nincs pontos egyezés, a kulcsszót tartalmazó (pl. "Cikkszám (SAP)", "Rendelt db") egyedi oszlopot is elfogadjuk.

/** Fejléckulcs: kisbetű, ékezet / írásjel / szóköz nélkül. */
export const headerKey = (v: unknown) =>
  String(v ?? '')
    .toLowerCase()
    .replace(/õ/g, 'ő')
    .replace(/û/g, 'ű')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/g, '');

/** Gyakori fejléc-változatok (a pontos kulcsok mellé). */
const aliases: Record<string, string[]> = {
  cikkszam: ['cikkszam', 'cikkkod', 'cikkszama', 'termekkod', 'termekkodja', 'tetelszam', 'azonosito', 'sku'],
  megnevezes: ['megnevezes', 'termeknev', 'termekmegnevezes', 'termekmegnevezese', 'cikknev', 'cikkmegnevezese', 'nev'],
  mennyiseg: ['mennyiseg', 'menny', 'darabszam', 'darab', 'db', 'qty'],
  rendelesidarabszam: ['rendelesidarabszam', 'rendeltdarabszam', 'rendeltmennyiseg', 'rendeltdb', 'rendelt'],
  rendelesikod: ['rendelesikod', 'rendelesszam', 'rendelesazonosito', 'megrendelesszam'],
  hatarido: ['hatarido', 'szallitasihatarido', 'kiszallitasihatarido', 'kertszallitasidatum', 'szallitasidatum'],
  datum: ['datum', 'konyvelesidatum', 'teljesitesdatuma', 'kelt'],
  tipus: ['tipus', 'koltsegtipus', 'mozgastipus'],
  termekcsoport: ['termekcsoport', 'anyagcsoport', 'cikkcsoport', 'csoport'],
};

/**
 * Oszlopindex a megadott kulcsok szerint:
 * 1. pontos egyezés (a kulcsok sorrendjében), 2. ismert változat, 3. a kulcsot tartalmazó egyetlen fejléc.
 */
export function findHeader(headers: string[], ...keys: string[]): number {
  const h = headers.map(headerKey);
  for (const k of keys) {
    const i = h.indexOf(k);
    if (i >= 0) return i;
  }
  for (const k of keys)
    for (const alt of aliases[k] ?? []) {
      const i = h.indexOf(alt);
      if (i >= 0) return i;
    }
  for (const k of keys) {
    if (k.length < 5) continue;
    const hits = h.map((x, i) => (x.includes(k) ? i : -1)).filter(i => i >= 0);
    if (hits.length === 1) return hits[0];
  }
  return -1;
}
/** Van-e a sorban a kulcsnak megfelelő oszlop (fejlécsor kereséséhez). */
export const hasHeader = (row: unknown[], ...keys: string[]) =>
  findHeader(
    row.map(v => String(v ?? '')),
    ...keys,
  ) >= 0;
