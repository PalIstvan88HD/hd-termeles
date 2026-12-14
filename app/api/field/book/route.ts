// MEO-gyűjtő könyvelése a gépen (Minőségügy → MEO): utómunka és selejt → raktári gyűjtő; raktári gyűjtő → készletre
// (a MEO áttárolási feladatának teljesítése a késztermékraktárba). A PDA gyűjtőiből így a tétel ugyanúgy eltűnik.
import { siteUser } from '../../../../lib/server-workspace';
import { actOnFieldItem, getFieldItem } from '../../../../lib/field-store';
import {
  bookQualityToStock,
  qualityBookRemaining,
  syncQualityStock,
  unsyncQualityStock,
} from '../../../../lib/wms-quality';
import { getConfig, requireRole } from '../../../../lib/wms-store';
import { applyAction, itemCode, type FieldItem, type QualityCheck } from '../../../../lib/field';

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

/** A raktári gyűjtő tételeinek még könyvelhető mennyisége (részleges könyvelés után). GET ?ids=a,b,c */
export async function GET(req: Request) {
  if (!(await siteUser())) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  const ids = (new URL(req.url).searchParams.get('ids') ?? '').split(',').filter(Boolean).slice(0, 300);
  const out: Record<string, number> = {};
  for (const id of ids) {
    const item = (await getFieldItem(id)) as FieldItem<QualityCheck> | null;
    if (item?.kind === 'quality' && item.data.queue === 'warehouse' && item.data.status !== 'done')
      out[id] = await qualityBookRemaining(item);
  }
  return json({ remaining: out });
}

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    const b = (await req.json().catch(() => ({}))) as { id?: unknown; toWh?: unknown; toLoc?: unknown; qty?: unknown };
    const item = typeof b.id === 'string' ? ((await getFieldItem(b.id)) as FieldItem<QualityCheck> | null) : null;
    if (!item || item.kind !== 'quality') return json({ error: 'A tétel nem található.' }, 404);
    const q = item.data,
      by = user.displayName;
    if (q.status === 'done') return json({ item });
    if (q.queue === 'afterwork') {
      // kijavítva → raktári gyűjtő (a PDA-s „Kijavítva” megfelelője)
      const next = await actOnFieldItem(item.id, { action: 'done', note: 'könyvelve a gépen' }, by, 'book-aw-' + Date.now());
      await syncQualityStock(next as FieldItem<QualityCheck>, by).catch(e => console.error('Raktári szinkron:', e));
      return json({ item: next });
    }
    if (q.queue === 'scrap') {
      // selejtből a raktári gyűjtőbe: a minősítés „Jó” lesz (új könyvelési változat, zárolás feloldva)
      const action = { action: 'edit' as const, patch: { result: 'ok' as const } };
      applyAction('quality', q, action, by, new Date().toISOString());
      await unsyncQualityStock(item, by);
      const next = await actOnFieldItem(item.id, action, by, 'book-sc-' + Date.now());
      await syncQualityStock(next as FieldItem<QualityCheck>, by).catch(e => console.error('Raktári szinkron:', e));
      return json({ item: next });
    }
    // raktári gyűjtő → készletre: raktáros vagy jóváhagyó szerepkör kell (mint a raktári PDA-n)
    requireRole(await getConfig(), by, 'store', 'approver');
    const qty = b.qty === undefined || b.qty === null || b.qty === '' ? undefined : Number(b.qty);
    const tasks = await bookQualityToStock(item, by, {
      toWh: typeof b.toWh === 'string' ? b.toWh : undefined,
      toLoc: typeof b.toLoc === 'string' ? b.toLoc : undefined,
      qty,
    });
    console.log(`MEO készletre könyvelve: ${itemCode(item)} ${qty ?? 'mind'} db → ${b.toWh || 'alap'} (${by})`);
    const fresh = (await getFieldItem(item.id)) as FieldItem<QualityCheck>;
    // a feladat teljesült: a tétel lezárul (a PDA-gyűjtőből is eltűnik); részlegesnél nyitva marad a maradékkal
    const done = tasks.every(t => t.status === 'done');
    const next =
      done && fresh.data.status !== 'done'
        ? await actOnFieldItem(item.id, { action: 'done', note: 'készletre véve (gép)' }, by, 'book-wh-' + Date.now())
        : fresh;
    return json({ item: next, remaining: done ? 0 : await qualityBookRemaining(next as FieldItem<QualityCheck>) });
  } catch (e) {
    const err = e as Error & { status?: number };
    if (!err.status) console.error(e);
    return json({ error: err.message || 'A könyvelés nem sikerült.' }, err.status ?? 400);
  }
}
