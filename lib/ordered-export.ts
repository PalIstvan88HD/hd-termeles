import * as XLSX from 'xlsx';
import type { State } from './model';
import { cleanKey } from './manufacturing';
export function orderedWorkbook(state: State) {
  const file = state.manufacturing?.orders,
    legacy = state.orderData?.active;
  const rows =
    file?.rows ??
    legacy?.rows.map(r => ({ sku: r.skus.join(' / '), name: r.name, qty: r.ordered, row: r.sourceRow ?? 0 })) ??
    [];
  const totals = new Map<string, { sku: string; name: string; qty: number; lines: number }>();
  for (const r of rows) {
    const key = r.sku ? 'sku:' + cleanKey(r.sku) : 'name:' + cleanKey(r.name),
      v = totals.get(key) ?? { sku: r.sku, name: r.name, qty: 0, lines: 0 };
    v.qty += r.qty;
    v.lines++;
    totals.set(key, v);
  }
  const book = XLSX.utils.book_new(),
    append = (name: string, data: unknown[][], widths: number[]) => {
      const sheet = XLSX.utils.aoa_to_sheet(data);
      sheet['!cols'] = widths.map(wch => ({ wch }));
      if (data.length > 1)
        sheet['!autofilter'] = {
          ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: data.length - 1, c: data[0].length - 1 } }),
        };
      XLSX.utils.book_append_sheet(book, sheet, name);
    };
  append(
    'Összes rendelt tétel',
    [
      ['Cikkszám', 'Termék', 'Forráslista szerinti mennyiség (db)', 'Rendelési sorok száma'],
      ...[...totals.values()]
        .sort((a, b) => a.name.localeCompare(b.name, 'hu'))
        .map(r => [r.sku, r.name, r.qty, r.lines]),
    ],
    [24, 64, 38, 26],
  );
  append(
    'Rendelési sorok',
    [
      [
        'Cikkszám',
        'Termék',
        'Forrásmennyiség (db)',
        'Rendelés',
        'Tétel',
        'Rendelés dátuma',
        'Határidő',
        'Eredetileg rendelt (db)',
        'Kiszállított (db)',
        'Forrássor',
        'Megjegyzés',
        'Megrendelő',
      ],
      ...rows.map(r => [
        r.sku,
        r.name,
        r.qty,
        'order' in r ? r.order : '',
        'lineId' in r ? r.lineId : '',
        'orderDate' in r ? r.orderDate : '',
        'dueDate' in r ? r.dueDate : '',
        'orderedQty' in r ? r.orderedQty : null,
        'shippedQty' in r ? r.shippedQty : null,
        r.row,
        'note' in r ? r.note : '',
        'customer' in r ? r.customer : '',
      ]),
    ],
    [24, 64, 28, 22, 18, 22, 22, 26, 24, 16, 60, 36],
  );
  append(
    'Adatforrás',
    [
      ['Forrás', file?.name ?? legacy?.name ?? 'Nincs rendelési lista'],
      ['Exportált sorok', rows.length],
      [
        'Értelmezés',
        file?.format === 'backlog'
          ? 'A forrásmennyiség az ellenőrzött nyitott rendelési igény.'
          : 'A forrásmennyiség a betöltött rendelési lista mennyisége.',
      ],
      [
        'Tartalom',
        'Minden megrendelt tétel; a képernyő szűrése, besorolás, törölt/elrejtett és jóváhagyott állapot nem szűri az exportot. A külön alkatrészigényeket nem adjuk hozzá újra a rendelésekhez.',
      ],
    ],
    [28, 110],
  );
  return book;
}
