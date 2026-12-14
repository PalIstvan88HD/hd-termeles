import * as XLSX from 'xlsx';
import type { SalesReport, SalesRow } from './sales-report';
const headings = [
  'Cikkszám',
  'Termék',
  'Besorolás',
  'Rendelt összesen (db)',
  'Nyitott igény (db)',
  'Készlet / testkészlet (db)',
  'Legyártva a tényidőszakban (db)',
  'Jövőbeli öntésterv (db)',
  'Statisztikai gyártási becslés (db)',
  'Becslési sáv alja (db)',
  'Becslési sáv teteje (db)',
  'Tervvel számolt többlet (db)',
  'Utolsó termelési adat',
  'Megjegyzés',
];
const values = (r: SalesRow) => [
  r.skus.join(' / '),
  r.name,
  r.kind,
  r.ordered,
  r.open,
  r.stock,
  r.produced,
  r.planned,
  r.estimate,
  r.low,
  r.high,
  r.surplus,
  r.lastProduction,
  r.note,
];
export function salesWorkbook(report: SalesReport) {
  const book = XLSX.utils.book_new();
  const overview = [
    ['HD-ROTATECH · ÉRTÉKESÍTÉSI ÉS MARKETING KIMUTATÁS'],
    ['Készült', report.asOf],
    ['Termelési tényidőszak', `${report.from} – ${report.to}`],
    ['Terv és becslés időszaka', `${report.forecastFrom} – ${report.until}`],
    ['Utolsó termelési adatnap', report.lastActual ?? 'Nincs'],
    ['Készlet dátuma', report.stockDate ?? 'Nincs készletadat'],
    ['Rendelés forrása', report.orderSource],
    ['Rendelés betöltve', report.orderAt ?? 'Nincs'],
    ['Összesített rendelt termékek száma', report.rows.length],
    [],
    ['A kimutatás olvasása'],
    ...report.warnings.map(w => [w]),
    ['Az üres számozott mező hiányzó / nem egyértelmű adatot jelent. A 0 ismert nulla.'],
    [
      'A Rendelt termékek lap minden releváns rendelt terméket tartalmaz, külön fedelek és gumitömítések nélkül, jóváhagyástól és elrejtéstől függetlenül.',
    ],
    ['A Gyártási részletek a részalkatrész-igényeket is tartalmazza. A két lap mennyiségei nem összeadhatók.'],
    ['Marketing visszajelzés: prioritás, akciókezdés és kívánt készlet kitöltése után küldjék vissza a termelésnek.'],
    ['A visszajelző lap kitöltése önmagában nem módosítja az öntéstervet.'],
  ];
  const append = (name: string, rows: unknown[][], widths: number[], table = false) => {
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = widths.map(wch => ({ wch }));
    if (table && rows.length > 1)
      sheet['!autofilter'] = {
        ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }),
      };
    XLSX.utils.book_append_sheet(book, sheet, name);
  };
  append('Útmutató', overview, [68, 60]);
  append(
    'Rendelt termékek',
    [
      ['Értékesítési cikkszám', 'Gyártási cikkszám', headings[1], ...headings.slice(3, 9), headings[11], headings[13]],
      ...report.rows.map(r => [
        r.skus.join(' / '),
        r.productionSkus.join(' / '),
        r.name,
        r.ordered,
        r.open,
        r.stock,
        r.produced,
        r.planned,
        r.estimate,
        r.surplus,
        r.note,
      ]),
    ],
    [22, 22, 48, 20, 20, 22, 24, 22, 26, 25, 70],
    true,
  );
  append(
    'Gyártási részletek',
    [headings, ...report.production.map(values)],
    [22, 48, 25, 18, 18, 20, 24, 22, 25, 22, 22, 24, 20, 85],
    true,
  );
  append(
    'Marketing visszajelzés',
    [
      [
        'Értékesítési cikkszám',
        'Gyártási cikkszám',
        'Termék',
        'Nyitott igény (db)',
        'Készlet / testkészlet (db)',
        'Jövőbeli öntésterv (db)',
        'Tervvel számolt többlet (db)',
        'Hirdetésben kiemeljük? (IGEN/NEM)',
        'Prioritás (1 = legsürgősebb)',
        'Akció indulása (ÉÉÉÉ-HH-NN)',
        'Kívánt készlet az akcióra (db)',
        'Marketing megjegyzés',
      ],
      ...report.rows.map(r => [
        r.skus.join(' / '),
        r.productionSkus.join(' / '),
        r.name,
        r.open,
        r.stock,
        r.planned,
        r.surplus,
        '',
        '',
        '',
        '',
        '',
      ]),
    ],
    [22, 22, 48, 20, 22, 22, 25, 32, 28, 28, 30, 60],
    true,
  );
  book.Props = {
    Title: 'HD-Rotatech · Értékesítési és marketing kimutatás',
    Subject: `Tény: ${report.from} – ${report.to}; előretekintés: ${report.until}`,
    Author: 'HD-Rotatech Kft.',
  };
  return book;
}
