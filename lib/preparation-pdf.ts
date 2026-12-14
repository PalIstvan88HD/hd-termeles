import { onePageTablePDF } from './one-page-table-pdf';
import { preparationTasks } from './preparation';
import type { State } from './model';
export async function preparationPDF(state: State, week: string) {
  const tasks = preparationTasks(state, week);
  return onePageTablePDF({
    title: 'HD-ROTATECH | Forma-előkészítési feladatlista',
    subtitle: `Hét kezdete: ${week} · ${tasks.length} feladat · ${tasks.filter(p => p.prep === 'Előkészítve').length} előkészítve · A4 fekvő`,
    headers: [
      'Felhasználás napja',
      'Gép / kar / oldal',
      'Termék / szerszám',
      'Megjegyzés',
      'Előkészítés',
      'Szerszámcsere',
    ],
    weights: [1, 1.25, 2.5, 2, 1.3, 1.1],
    rows: tasks.map(p => {
      const background = p.prep === 'Előkészítve' ? '#d9f2e0' : '#ffffff';
      return [
        p.date,
        p.arm + '\n' + p.side,
        p.product + '\n' + (p.mold || 'Nincs szerszámazonosító'),
        p.note || '—',
        p.prep,
        p.done ? 'Elvégezve' : 'Elvégzendő',
      ].map((text, i) => ({ text, bold: i === 2, background }));
    }),
    footer: 'Az aktuális öntésterv látható szerszámcsere-feladatai · 1 / 1',
    fontSize: 9,
  });
}
