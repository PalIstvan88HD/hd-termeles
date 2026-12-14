import * as XLSX from 'xlsx';
import { siteUser } from '../../../../../lib/server-workspace';
import { salesReportForRequest } from '../../../../../lib/sales-report-server';
import { salesWorkbook } from '../../../../../lib/sales-export';
export async function GET(req: Request) {
  if (!(await siteUser())) return new Response('Bejelentkezés szükséges.', { status: 401 });
  try {
    const report = await salesReportForRequest(req),
      bytes = XLSX.write(salesWorkbook(report), { type: 'array', bookType: 'xlsx' });
    return new Response(bytes, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="rotatech-ertekesites-marketing-${report.asOf}-${report.until}.xlsx"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response(
      e instanceof Error && e.message.startsWith('Érvényes tényidőszak')
        ? e.message
        : 'Az Excel-export nem sikerült. Töltsd újra a kimutatást, majd próbáld újra.',
      { status: 400 },
    );
  }
}
