import { calendarsForWeek } from '../../../../lib/work-calendar-server';
import { env } from 'cloudflare:workers';
import { siteUser, readPayload } from '../../../../lib/server-workspace';
import { snapshotFor, validWeek } from '../../../../lib/releases';
import { releasePDF } from '../../../../lib/release-pdf';
export async function GET(req: Request) {
  try {
    const user = await siteUser();
    if (!user) return new Response(null, { status: 401 });
    const q = new URL(req.url).searchParams;
    const week = q.get('week') ?? '',
      kind = q.get('kind') === 'shifts' ? 'shifts' : 'plan';
    if (!validWeek(week)) return new Response('Érvénytelen hét.', { status: 400 });
    const row = await env
      .DB!.prepare('SELECT payload,revision FROM workspace WHERE id=?')
      .bind('rotatech')
      .first<{ payload: string; revision: number }>();
    if (!row || row.revision !== Number(q.get('revision')))
      return new Response('A terv közben módosult. Frissítsd az oldalt.', { status: 409 });
    const last = await env
      .DB!.prepare('SELECT MAX(version) AS version FROM plan_releases WHERE kind=? AND week=?')
      .bind(kind, week)
      .first<{ version: number | null }>();
    const state = await readPayload(row.payload, row.revision);
    const s = {
      ...snapshotFor(
        state,
        kind,
        week,
        (last?.version ?? 0) + 1,
        user.displayName,
        new Date().toISOString(),
        undefined,
        kind === 'shifts' ? await calendarsForWeek(state, week) : {},
      ),
      preview: true,
    };
    if (kind === 'plan') {
      if (q.has('weekends')) {
        s.showSaturday = q.get('weekends') === '1';
        s.showSunday = q.get('weekends') === '1';
      }
      if (q.has('saturday')) s.showSaturday = q.get('saturday') === '1';
      if (q.has('sunday')) s.showSunday = q.get('sunday') === '1';
    }
    const bytes = await releasePDF(
      s,
      kind === 'shifts' || q.get('size') === 'A4' ? 'A4' : 'A3',
      q.get('separate') !== '0',
      q.get('layout') === 'detailed' ? 'detailed' : 'one-page',
    );
    return new Response(new Uint8Array(bytes).buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="terv-elonezet.pdf"',
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (e) {
    console.error(e);
    return new Response('A PDF előnézet nem készíthető el.', { status: 500 });
  }
}
