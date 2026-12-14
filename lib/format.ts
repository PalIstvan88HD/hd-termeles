// Közös magyar megjelenítés: hónapnevek és számformázás (egy helyen, hogy minden nézet ugyanúgy írja).
export const MONTHS = ['január', 'február', 'március', 'április', 'május', 'június', 'július', 'augusztus', 'szeptember', 'október', 'november', 'december'];
export const MONTHS_SHORT = ['jan', 'febr', 'márc', 'ápr', 'máj', 'jún', 'júl', 'aug', 'szept', 'okt', 'nov', 'dec'];
/** Szám magyar ezres tagolással, legfeljebb `d` tizedesjeggyel. */
export const num = (n: number, d = 0) => n.toLocaleString('hu-HU', { maximumFractionDigits: d });
