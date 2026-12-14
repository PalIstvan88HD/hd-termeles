// Havi jelenléti összesítő PDF (pénzügy): /api/lead/report?month=ÉÉÉÉ-HH
import { budapestToday } from '../../../../lib/model';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { activeEmployees } from '../../../../lib/employee-directory';
import { getAllowances, leavesOf, listLead } from '../../../../lib/lead-store';
import { allowancesFor } from '../../../../lib/leave-rules';
import { monthlyPDF, monthlySummary } from '../../../../lib/lead-report';
import type { Attendance, LeadRecord } from '../../../../lib/lead';

const today = budapestToday;

export async function GET(req: Request) {
  const user = await siteUser();
  if (!user) return new Response(null, { status: 401 });
  const month = new URL(req.url).searchParams.get('month') ?? '';
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return new Response('Érvénytelen hónap.', { status: 400 });
  try {
    const year = month.slice(0, 4),
      state = await readWorkspace();
    const attendance = (await listLead(month + '-01', month + '-31')).filter(r => r.kind === 'attendance') as LeadRecord<Attendance>[];
    const rows = monthlySummary(month, activeEmployees(state), state.shifts, await leavesOf(year), attendance, allowancesFor(activeEmployees(state), state.employeeProfiles, year, await getAllowances(year)), today(), allowancesFor(activeEmployees(state), state.employeeProfiles, year, await getAllowances(year, 'sick'), 'sick'));
    const bytes = await monthlyPDF(month, rows, user.displayName);
    return new Response(new Uint8Array(bytes).buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        // download=1: letöltés (az Outlook-gombhoz), különben megnyitás a böngészőben
        'Content-Disposition': `${new URL(req.url).searchParams.get('download') ? 'attachment' : 'inline'}; filename="jelenleti-osszesito-${month}.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A havi összesítő nem készíthető el.', { status: 500 });
  }
}
