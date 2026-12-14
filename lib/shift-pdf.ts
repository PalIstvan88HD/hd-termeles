import { stationColor } from './station-colors';
import { plannerDates, snapshotDays, dayLabel } from './planner-calendar';
import { shiftAreas, shiftLayout, shiftRowsFor } from './shift-planning';
import { onePageTablePDF, type TableCell } from './one-page-table-pdf';
import type { ReleaseSnapshot } from './releases';
export async function shiftRosterPDF(s: ReleaseSnapshot, _size: 'A4' | 'A3' = 'A4') {
  const dates = plannerDates(s.week, snapshotDays(s));
  const sections = ['Délelőtt', 'Délután'].map(shift => {
    const rows: TableCell[][] = [];
    for (const area of shiftAreas(s.shifts, s.week)) {
      const layout = shiftLayout(s.shifts, s.week, area.area, shiftRowsFor(s, s.week, area.area, shift), shift),
        background = stationColor(area.area).background;
      for (let row = 0; row < layout.count; row++) {
        const here = (date: string) =>
          s.shifts.find(
            p => p.date === date && p.shift === shift && p.area === area.area && layout.positions.get(p.id) === row,
          );
        // a teljesen üres sor (egyik napon sincs beosztás) nem kerül a kiadott beosztásba
        if (!dates.some(here)) continue;
        rows.push([
          { text: area.label + '\n' + (row + 1) + '. hely', bold: true, background },
          ...dates.map(date => {
            const p = here(date);
            return {
              text: p
                ? `${p.name}\n${p.status === 'Szabadság' ? 'SZABADSÁG' : p.status === 'Beosztva' ? Math.max(8, p.hours) + ' óra' : p.status}${p.moved ? '\nÁTHELYEZVE' : ''}`
                : '—',
              bold: !!p,
              background: p?.status === 'Szabadság' ? '#d9f2e0' : p?.moved ? '#fff0b3' : background,
            };
          }),
        ]);
      }
    }
    return {
      heading: shift + ' · heti beosztás',
      headers: [
        'Gép / munkakör',
        ...dates.map(
          d => dayLabel(d, true) + ' ' + d.slice(5) + (s.calendarLabels?.[d] ? '\n' + s.calendarLabels[d] : ''),
        ),
      ],
      weights: [1.5, ...dates.map(() => 1)],
      rows,
    };
  });
  // a teljesen üres műszak (pl. nincs délutáni beosztás) sem kerül a PDF-be
  const used = sections.filter(x => x.rows.length).length ? sections.filter(x => x.rows.length) : sections.slice(0, 1);
  return onePageTablePDF({
    ...used[0],
    sections: used,
    title: 'HD-ROTATECH | Teljes műszakbeosztás',
    subtitle: `${s.week} – ${dates.at(-1)} · ${s.preview ? 'ELŐNÉZET' : 'KIADOTT'} · v${s.version} · Mindkét műszak · A4 álló`,
    orientation: 'portrait',
    footer: 'Zöld: szabadság · Sárga: áthelyezve · Minimum 8 óra/nap · Minden munkakör · 1 / 1',
    fontSize: 9,
  });
}
