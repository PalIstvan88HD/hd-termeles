import { env } from 'cloudflare:workers';
import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { validWeek } from '../../../../lib/releases';
import { preparationPDF } from '../../../../lib/preparation-pdf';
import { emlDraft } from '../../../../lib/release-mail';
import { parseRecipients } from '../../../../lib/mail-recipients';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    const q = new URL(req.url).searchParams,
      week = q.get('week') ?? '',
      eml = q.get('format') === 'eml';
    if (!validWeek(week)) return new Response('Érvénytelen hét.', { status: 400 });
    const bytes = await preparationPDF(await readWorkspace(), week);
    const name = `forma-elokeszites-${week}-A4.pdf`;
    if (eml) {
      // Outlook-piszkozat a mentett címzettekkel (Beállítások › Kiadás címzettjei); a felhasználó küldi el
      const rows = await env
        .DB!.prepare('SELECT recipient FROM communication_settings')
        .all<{ recipient: string }>();
      const to = [...new Set(rows.results.flatMap(r => parseRecipients(r.recipient ?? '')))];
      const draft = emlDraft(
        to,
        `Szerszámcserék / forma-előkészítés · ${week} hét`,
        `Szia!\n\nMellékelten a(z) ${week} heti szerszámcserék (forma-előkészítési lista).\n\nHD-Termelés`,
        name,
        new Uint8Array(bytes),
      );
      return new Response(draft, {
        headers: {
          'Content-Type': 'message/rfc822',
          'Content-Disposition': `attachment; filename="${name.replace('.pdf', '.eml')}"`,
          'Cache-Control': 'private, no-store',
        },
      });
    }
    return new Response(new Uint8Array(bytes).buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${name}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A feladatlista PDF nem készíthető el.', { status: 500 });
  }
}
