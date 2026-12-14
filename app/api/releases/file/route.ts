import { env } from 'cloudflare:workers';
import { siteUser } from '../../../../lib/server-workspace';
import { getRelease, releaseSnapshot } from '../../../../lib/release-store';
import { releasePDF } from '../../../../lib/release-pdf';
import { releaseFilename } from '../../../../lib/releases';
import { emailDraft } from '../../../../lib/release-mail';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return new Response(null, { status: 401 });
    const q = new URL(req.url).searchParams,
      r = await getRelease(q.get('id') ?? '');
    if (!r) return new Response(null, { status: 404 });
    const snapshot = await releaseSnapshot(r),
      size = r.kind === 'shifts' || q.get('size') === 'A4' ? 'A4' : 'A3',
      separate = q.get('separate') !== '0',
      eml = q.get('format') === 'eml';
    if (snapshot.kind === 'plan') {
      if (q.has('weekends')) {
        snapshot.showSaturday = q.get('weekends') === '1';
        snapshot.showSunday = q.get('weekends') === '1';
      }
      if (q.has('saturday')) snapshot.showSaturday = q.get('saturday') === '1';
      if (q.has('sunday')) snapshot.showSunday = q.get('sunday') === '1';
    }
    const bytes = await releasePDF(snapshot, size, separate, q.get('layout') === 'detailed' ? 'detailed' : 'one-page');
    const name = releaseFilename(snapshot, size);
    return new Response(eml ? emailDraft(r, snapshot, bytes) : new Uint8Array(bytes).buffer, {
      headers: {
        'Content-Type': eml ? 'message/rfc822' : 'application/pdf',
        'Content-Disposition':
          (q.get('download') === '1' || eml ? 'attachment' : 'inline') +
          '; filename="' +
          (eml ? name.replace('.pdf', '.eml') : name) +
          '"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A kiadott fájl nem érhető el.', { status: 500 });
  }
}
