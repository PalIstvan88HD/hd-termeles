import * as XLSX from 'xlsx';
import { readWorkspace, siteUser } from '../../../../../lib/server-workspace';
import { orderedWorkbook } from '../../../../../lib/ordered-export';
export async function GET() {
  if (!(await siteUser())) return new Response('Bejelentkezés szükséges.', { status: 401 });
  try {
    const bytes = XLSX.write(orderedWorkbook(await readWorkspace()), { bookType: 'xlsx', type: 'array' });
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="rotatech-osszes-megrendelt-tetel.xlsx"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A rendelési Excel-export nem sikerült.', { status: 500 });
  }
}
