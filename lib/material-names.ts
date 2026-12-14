import { norm } from './model';
// Explicit approved materials. Normalize spacing, case, accents and punctuation,
// but require the whole designation to avoid accepting finished products.
export const approvedMaterialNames = [
  'Moharam MDPE MP 3405U_Green',
  'ICORENE 3855 ORANGE 3418',
  'MDPE MP 3450U_RED (Moharam)',
  'ICORENE 3560 GREY 7433',
  'RX 101 GREEN 7167',
  'RESINEX RX102 SANDSTONE GRANITE 10013',
  'Resinex RX102 Quartz Granite 10049',
  'Ultra Polymers NV Ravaroto ME 8152 Natural',
  'Moharam MDPE RX 840 Natural',
  'Moharam MDPE MP3450U Black',
  'Moharam MDPE Mp 3405U_Blue',
  'ICORENE 3855 YELLOW 2906',
  'Resinex RX 103 (habosító a.a. vízórához)',
  'MDPE MP 3450U Natural (Moharam)',
  'Natural alapanyag (specific) Incorene 1339',
  'Roto Prime LL650P Natural',
  'Microlex Gerbaldo RM437R Premium Black',
  'Egyiptomi Natural 25kg',
  'HDPE UP 203 OG Natural',
  'Egyeuroptene HX 3405 U Natural',
  'MDPE Moharam Yellow',
  'Moharam MP3450U grey',
  'Moharam MP3450U ORANGE',
  'Moharam MDPE MP3840 U Black',
  'Moharam MDPE MP3840 U natural',
  'Egyeuroptene HX 3405 U Black',
] as const;
const key = (s: unknown) => norm(s).replace(/[^a-z0-9]/g, '');
const approved = new Set(approvedMaterialNames.map(key));
export function approvedMaterialName(value: unknown) {
  return approved.has(key(value));
}
export function isMaterialRow(sku: string, group: string, type: unknown, name: unknown = '') {
  return (
    norm(type) === 'raktari koltseg' &&
    ((/^101\d/.test(sku) && norm(group).includes('polietilen')) ||
      [sku, group.replace(/\s*\(\d+\)\s*$/, ''), name].some(approvedMaterialName))
  );
}
