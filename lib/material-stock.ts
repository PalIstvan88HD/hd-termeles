import { validReportRange } from './report';
import { norm, type State } from './model';
import { stockKey, type StockFile, type StockRow } from './manufacturing';
import { approvedMaterialName } from './material-names';
export type InventoryUnit = '' | 'kg' | 't' | 'g' | 'db' | 'l' | 'm³';
export type InventoryMaterial = {
  id: string;
  sku: string;
  name: string;
  color: string;
  unit: InventoryUnit;
  visible: boolean;
};
export type MaterialInventory = { items: InventoryMaterial[]; snapshot?: StockFile | null };
export const inventoryUnits: InventoryUnit[] = ['kg', 't', 'g', 'db', 'l', 'm³'];
export function inventoryUnit(value: unknown): InventoryUnit {
  const key = norm(value).replace(/[^a-z0-9³]/g, '');
  if (['kg', 'kilogramm', 'kilogram', 'kgs'].includes(key)) return 'kg';
  if (['t', 'tonna', 'tonne'].includes(key)) return 't';
  if (['g', 'gramm', 'gram'].includes(key)) return 'g';
  if (['db', 'darab', 'pcs', 'pc'].includes(key)) return 'db';
  if (['l', 'liter', 'litre'].includes(key)) return 'l';
  if (['m3', 'm³', 'kobmeter'].includes(key)) return 'm³';
  return '';
}
export function materialColor(row: Pick<StockRow, 'name' | 'color'>) {
  if (row.color?.trim()) return row.color.trim();
  const name = norm(row.name);
  for (const [pattern, color] of [
    [/natural|natur|natúr/, 'Natúr'],
    [/black|fekete/, 'Fekete'],
    [/white|feher/, 'Fehér'],
    [/orange|narancs/, 'Narancs'],
    [/yellow|sarga|citrom/, 'Sárga'],
    [/green|zold/, 'Zöld'],
    [/blue|kek/, 'Kék'],
    [/grey|gray|szurke/, 'Szürke'],
    [/\bred\b|_red|piros/, 'Piros'],
    [/brown|barna/, 'Barna'],
    [/granite|granit/, 'Gránit'],
    [/anthracite|antracit/, 'Antracit'],
  ] as const)
    if (pattern.test(name)) return color;
  return 'Nincs besorolva';
}
export function likelyMaterial(row: StockRow) {
  return (
    /^101\d/.test(row.sku) ||
    approvedMaterialName(row.name) ||
    approvedMaterialName(row.group) ||
    /alapanyag|polietilen|polyethylen|polietilen|granulatum|polimer/.test(norm(row.group)) ||
    (!/^([23]\d{5,})/.test(row.sku) &&
      !/^test\b/.test(norm(row.name)) &&
      /\b(?:mdpe|hdpe|lldpe|ldpe|icorene|incorene|moharam|mohorem|moharam|resinex|ravaroto|rotoprime)\b/.test(
        norm(row.name),
      ))
  );
}
/** Mértékegység; a forrásban hiányzó egységnél a polietilén alapanyag (101… cikkszám) kg-ban értendő. */
export function rowUnit(row: Pick<StockRow, 'sku' | 'unit'>): InventoryUnit {
  return inventoryUnit(row.unit) || (/^101\d/.test(row.sku) ? 'kg' : '');
}
export function inventorySource(state: State) {
  return state.materialInventory?.snapshot ?? state.manufacturing?.stock ?? null;
}
export function inventoryMaterials(state: State): InventoryMaterial[] {
  const items = new Map((state.materialInventory?.items ?? []).map(i => [i.id, i]));
  for (const r of inventorySource(state)?.rows ?? []) {
    const id = stockKey(r);
    if (!items.has(id) && likelyMaterial(r))
      items.set(id, {
        id,
        sku: r.sku,
        name: r.name || r.sku,
        color: materialColor(r),
        unit: rowUnit(r),
        visible: true,
      });
  }
  return [...items.values()].sort((a, b) => a.name.localeCompare(b.name, 'hu'));
}
export function currentInventory(state: State) {
  const source = inventorySource(state),
    rows = new Map((source?.rows ?? []).map(r => [stockKey(r), r]));
  return inventoryMaterials(state).map(item => {
    const r = rows.get(item.id),
      sourceUnit = r ? rowUnit(r) : ('' as InventoryUnit),
      unit = sourceUnit || item.unit;
    return {
      ...item,
      color: r?.color?.trim() || item.color,
      sourceUnit,
      name: r?.name || item.name,
      sku: r?.sku || item.sku,
      unit,
      qty: r?.qty ?? null,
      present: !!r,
      sourceColor: r?.color ?? '',
    };
  });
}
export function inventoryTotals(rows: { qty: number | null; unit: InventoryUnit; present: boolean }[]) {
  const totals = new Map<InventoryUnit, number>();
  let massKg: number | null = null;
  for (const r of rows) {
    if (r.qty === null || !r.unit) continue;
    if (['kg', 't', 'g'].includes(r.unit)) {
      massKg = (massKg ?? 0) + r.qty * (r.unit === 't' ? 1000 : r.unit === 'g' ? 0.001 : 1);
    } else totals.set(r.unit, (totals.get(r.unit) ?? 0) + r.qty);
  }
  return {
    massKg,
    otherTotals: [...totals].map(([unit, qty]) => ({ unit, qty })),
    missingQuantity: rows.filter(r => r.qty === null).length,
    missingUnit: rows.filter(r => !r.unit && r.present).length,
    negative: rows.filter(r => r.qty !== null && r.qty < 0).length,
  };
}
export function inventorySummary(state: State) {
  const rows = currentInventory(state).filter(r => r.visible);
  return { source: inventorySource(state), rows, ...inventoryTotals(rows) };
}

export function applyInventorySnapshot(state: State, snapshot: StockFile, allMaterials = false): State {
  const current = inventoryMaterials(state),
    items = new Map(current.map(i => [i.id, i]));
  for (const row of snapshot.rows) {
    const id = stockKey(row);
    if (!items.has(id) && (allMaterials || likelyMaterial(row)))
      items.set(id, {
        id,
        sku: row.sku,
        name: row.name || row.sku,
        color: materialColor(row),
        unit: rowUnit(row),
        visible: true,
      });
  }
  return { ...state, materialInventory: { items: [...items.values()], snapshot } };
}
export function validateMaterialInventory(state: State) {
  const inv = state.materialInventory;
  if (!inv) return;
  if (new Set(inv.items.map(i => i.id)).size !== inv.items.length || inv.items.some(i => i.id !== stockKey(i)))
    throw Error('Hibás vagy ismétlődő alapanyag-azonosító.');
  if (inv.snapshot && !validReportRange(inv.snapshot.date, inv.snapshot.date)) throw Error('Érvénytelen készletnap.');
}
