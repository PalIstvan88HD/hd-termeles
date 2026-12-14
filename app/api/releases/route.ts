import { calendarsForWeek } from '../../../lib/work-calendar-server';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { readPayload, siteUser } from '../../../lib/server-workspace';
import { snapshotFor, validWeek, type ReleaseMeta } from '../../../lib/releases';
import { getRelease, releaseColumns, releaseSnapshot, mailReady } from '../../../lib/release-store';
import { releasePDF } from '../../../lib/release-pdf';
import { sendReleaseEmail } from '../../../lib/release-mail';
import { parseRecipients, validRecipients } from '../../../lib/mail-recipients';
export async function GET(req: Request) {
  try {
    if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const params = new URL(req.url).searchParams,
      week = params.get('week') ?? '';
    if (!validWeek(week)) return Response.json({ error: 'Érvénytelen hét.' }, { status: 400 });
    const rows = await env
      .DB!.prepare(`SELECT ${releaseColumns} FROM plan_releases WHERE week=? ORDER BY created_at DESC LIMIT 100`)
      .bind(week)
      .all<ReleaseMeta>();
    // ?latest=plan|shifts: a legutóbbi kiadás tételei is (a „kiadás óta módosult” jelzéshez)
    const latestKind = params.get('latest');
    let latest = null;
    if (latestKind === 'plan' || latestKind === 'shifts') {
      const last = rows.results.filter(r => r.kind === latestKind).sort((a, b) => b.version - a.version)[0];
      if (last) {
        const snapshot = await releaseSnapshot(last);
        latest = {
          version: last.version,
          createdAt: last.createdAt,
          actor: last.actor,
          items: latestKind === 'plan' ? snapshot.plans : snapshot.shifts,
        };
      }
    }
    return Response.json(
      { releases: rows.results, mailReady: mailReady(), latest },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A kiadások nem tölthetők be.' }, { status: 500 });
  }
}
const schema = z.object({
  requestId: z.string().uuid(),
  kind: z.enum(['plan', 'shifts']),
  week: z.string().refine(validWeek),
  revision: z.number().int().min(0),
  recipient: z.string().max(13000).refine(validRecipients),
  recipientName: z.string().max(150),
  sendEmail: z.boolean(),
});
export async function POST(req: Request) {
  try {
    const user = await siteUser();
    if (!user) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') !== new URL(req.url).origin) return new Response(null, { status: 403 });
    const input = schema.safeParse(await req.json());
    if (!input.success) return Response.json({ error: 'Hiányos vagy hibás kiadási adatok.' }, { status: 400 });
    const b = input.data;
    b.recipient = parseRecipients(b.recipient).join(', ');
    const duplicate = await getRelease(b.requestId);
    if (duplicate) return Response.json({ release: duplicate });
    if (b.sendEmail && (!b.recipient || !mailReady()))
      return Response.json(
        { error: 'Az e-mailhez címzett és beállított levélküldés szükséges. A terv e-mail nélkül is kiadható.' },
        { status: 400 },
      );
    const row = await env
      .DB!.prepare('SELECT payload,revision FROM workspace WHERE id=?')
      .bind('rotatech')
      .first<{ payload: string; revision: number }>();
    if (!row || row.revision !== b.revision)
      return Response.json(
        { error: 'A terv közben módosult. Frissítsd az adatokat és nézd át újra.' },
        { status: 409 },
      );
    const state = await readPayload(row.payload, row.revision);
    const previous = await env
      .DB!.prepare(`SELECT ${releaseColumns} FROM plan_releases WHERE kind=? AND week=? ORDER BY version DESC LIMIT 1`)
      .bind(b.kind, b.week)
      .first<ReleaseMeta>();
    const version = (previous?.version ?? 0) + 1;
    const createdAt = new Date().toISOString();
    const snapshot = snapshotFor(
      state,
      b.kind,
      b.week,
      version,
      user.displayName,
      createdAt,
      previous ? await releaseSnapshot(previous) : undefined,
      b.kind === 'shifts' ? await calendarsForWeek(state, b.week) : {},
    );
    if (!(b.kind === 'plan' ? snapshot.plans : snapshot.shifts).length)
      return Response.json({ error: 'Az üres hét nem adható ki.' }, { status: 400 });
    const objectKey = 'releases/' + b.requestId;
    const pdf = await releasePDF(snapshot, b.kind === 'shifts' ? 'A4' : 'A3');
    await env.BUCKET!.put(objectKey + '.json', JSON.stringify(snapshot), {
      httpMetadata: { contentType: 'application/json' },
    });
    await env.BUCKET!.put(objectKey + '.pdf', pdf, { httpMetadata: { contentType: 'application/pdf' } });
    try {
      const result = await env
        .DB!.prepare(
          'INSERT INTO plan_releases (id,kind,week,version,created_at,actor,source_revision,object_key,recipient,recipient_name,email_status,request_id) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM workspace WHERE id=? AND revision=?)',
        )
        .bind(
          b.requestId,
          b.kind,
          b.week,
          version,
          createdAt,
          user.displayName,
          row.revision,
          objectKey,
          b.recipient,
          b.recipientName,
          'not_requested',
          b.requestId,
          'rotatech',
          b.revision,
        )
        .run();
      if (!result.meta.changes)
        return Response.json({ error: 'A terv közben módosult. Frissítsd és add ki újra.' }, { status: 409 });
    } catch (e) {
      const existing = await getRelease(b.requestId);
      if (existing) return Response.json({ release: existing });
      return Response.json({ error: 'Közben új kiadás készült. Frissítsd az oldalt.' }, { status: 409 });
    }
    let release = (await getRelease(b.requestId))!;
    if (b.sendEmail) release = await sendReleaseEmail(release);
    return Response.json({ release }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error(e);
    return Response.json(
      { error: 'A kiadás nem sikerült teljesen. Frissítsd a kiadások listáját az újrapróbálás előtt.' },
      { status: 500 },
    );
  }
}
