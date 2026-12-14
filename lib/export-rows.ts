import type { Actual } from './model';
import type { managementMonths } from './management-report';
export function monthlyExportRows(monthly: ReturnType<typeof managementMonths>, scope: string) {
  return [
    [
      'Hónap',
      'Dátumtól',
      'Dátumig',
      'Gépkör',
      'Karszám (alkalom)',
      'Termék (db)',
      'Alapanyag (kg, teljes üzem)',
      'Utómunka (műveleti db, teljes üzem)',
      'Alapanyag lefedett napok',
    ],
    ...monthly.map(p => [
      p.key,
      p.from,
      p.to,
      scope,
      p.loadsValue,
      p.productsValue,
      p.kgValue,
      p.afterworkValue,
      p.materialDays,
    ]),
  ];
}
export function afterworkExportRows(rows: Actual[]) {
  return [
    ['Dátum', 'Dolgozó', 'Terület', 'Munkafázis', 'Termék / munkalap', 'Beírt darabszám', 'Selejt'],
    ...rows.map(r => [r.date, r.employee || '', r.arm, r.phase || r.kind, r.product, r.qty, r.scrap]),
  ];
}
export function normaxTemplateRows() {
  return [
    ['Dátum', 'Alkalmazott', 'Gép költséghely', 'Munkafázis', 'Munkalap neve', 'Beírt darabszám', 'Selejt'],
    ['2026-11-12', 'Mintadolgozó', 'Utómunka-1', 'Készremunkálás', 'Mintatermék', 7, 0],
  ];
}
export function catalogTemplateRows(kind: 'product' | 'tool') {
  return [
    ['Cikkszám', 'Név', 'Szerszámok', 'Megjegyzés', 'Súly kg', 'Fekete kg', 'Natúr kg', 'Sorozatszám'],
    [kind === 'product' ? 'TERM-001' : 'SZ-001', 'Mintatétel', '', ''],
  ];
}
