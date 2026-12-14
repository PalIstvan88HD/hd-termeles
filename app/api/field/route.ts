// MEO és karbantartási bejelentések: lista (GET), új tétel (POST), művelet/üzenet/javítás (PATCH), törlés (DELETE).
import { budapestToday } from '../../../lib/model';
import { siteUser } from '../../../lib/server-workspace';
import {
  actionInput,
  applyAction,
  editChanges,
  maintenanceInput,
  newMaintenanceTicket,
  newQualityCheck,
  qualityInput,
  stockFields,
  type FieldKind,
} from '../../../lib/field';
import {
  actOnFieldItem,
  createFieldItem,
  deleteFieldItem,
  getFieldItem,
  listFieldItems,
  maxRank,
  qualityBySerial,
  searchQuality,
} from '../../../lib/field-store';
import { itemCode, normSerial } from '../../../lib/field';
import { hidePlanPrep, syncPlanTasks, writeBackPrep } from '../../../lib/field-plan';
import { PUT as putState } from '../state/route';
import { syncQualityStock, unsyncQualityStock } from '../../../lib/wms-quality';
import type { FieldItem, QualityCheck } from '../../../lib/field';
// a MEO-tétel raktári oldala (csarnokraktár-készlet, zárolás, áttárolási feladat); hiba esetén a MEO-mentés érvényes marad
const syncStock = (item: FieldItem, by: string) =>
  item.kind === 'quality'
    ? syncQualityStock(item as FieldItem<QualityCheck>, by).catch(e => console.error('Raktári szinkron:', e))
    : Promise.resolve();

const today = budapestToday;

const kinds: FieldKind[] = ['quality', 'maintenance'];
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const sameOrigin = (req: Request) =>
  !req.headers.get('origin') || req.headers.get('origin') === new URL(req.url).origin;
async function body(req: Request) {
  const t = await req.text();
  if (t.length > 64000) throw Object.assign(Error('Túl nagy kérés.'), { status: 413 });
  try {
    return JSON.parse(t);
  } catch {
    throw Object.assign(Error('Érvénytelen kérés.'), { status: 400 });
  }
}
const uuid = (v: unknown) =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v) ? v : undefined;
const fail = (e: unknown) => {
  const err = e as Error & { status?: number };
  if (!err.status) console.error(e);
  return json({ error: err.status ? err.message : err.message || 'A művelet nem sikerült.' }, err.status ?? 400);
};

export async function GET(req: Request) {
  if (!(await siteUser())) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  const q = new URL(req.url).searchParams,
    kind = q.get('kind') as FieldKind;
  if (!kinds.includes(kind)) return json({ error: 'Ismeretlen lista.' }, 400);
  // keresés minden időszakból (pl. egyedi azonosító a gépen)
  const search = (q.get('q') ?? '').trim();
  if (search && kind === 'quality') {
    if (search.length < 2) return json({ items: [] });
    try {
      return json({ items: await searchQuality(search.slice(0, 80)) });
    } catch (e) {
      return fail(e);
    }
  }
  const days = Math.min(400, Math.max(1, Number(q.get('days') ?? 90) || 90));
  const since = new Date(Date.now() - days * 864e5).toISOString();
  try {
    // az öntéstervi szerszámcserék feladatai (forma előkészítése) – hiba esetén a lista akkor is betölt
    if (kind === 'maintenance') await syncPlanTasks(today()).catch(e => console.error('Öntéstervi feladatok:', e));
    return json({ items: await listFieldItems(kind, since), at: new Date().toISOString() });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (!sameOrigin(req)) return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    const b = await body(req);
    const at = new Date().toISOString();
    if (b.kind === 'quality') {
      const p = qualityInput.safeParse(b.data);
      if (!p.success) return json({ error: 'Hiányos vagy hibás adatok: ' + p.error.issues[0]?.path.join('.') }, 400);
      // minden termék egyedi azonosítója csak egyszer ellenőrizhető (az újraküldött ugyanaz a rögzítés nem számít)
      const serial = normSerial(p.data.serial ?? '');
      if (serial) {
        const existing = await qualityBySerial(serial);
        if (existing && existing.id !== uuid(b.clientId))
          return json(
            {
              error: `${serial} már ellenőrizve: ${itemCode(existing)} (${new Date(existing.createdAt).toLocaleDateString('hu-HU')}).`,
            },
            409,
          );
      }
      const item = await createFieldItem(
        'quality',
        newQualityCheck(p.data, user.displayName, at),
        user.displayName,
        uuid(b.clientId),
      );
      await syncStock(item, user.displayName);
      return json({ item });
    }
    if (b.kind === 'maintenance') {
      const p = maintenanceInput.safeParse(b.data);
      if (!p.success) return json({ error: 'Írd le röviden a hibát (legalább 3 karakter).' }, 400);
      const rank = (await maxRank()) + 1;
      return json({
        item: await createFieldItem(
          'maintenance',
          newMaintenanceTicket(p.data, user.displayName, at, rank),
          user.displayName,
          uuid(b.clientId),
        ),
      });
    }
    return json({ error: 'Ismeretlen típus.' }, 400);
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (!sameOrigin(req)) return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    const b = await body(req);
    const a = actionInput.safeParse(b.action);
    if (typeof b.id !== 'string' || !a.success) return json({ error: 'Érvénytelen művelet.' }, 400);
    let restock = false;
    if (a.data.action === 'edit') {
      const before = await getFieldItem(b.id);
      if (!before || before.kind !== 'quality') return json({ error: 'A tétel nem található.' }, 404);
      const ch = editChanges(before.data as QualityCheck, a.data.patch);
      if (ch.serial) {
        const other = await qualityBySerial(ch.serial);
        if (other && other.id !== before.id)
          return json({ error: `${ch.serial} már szerepel: ${itemCode(other)}.` }, 409);
      }
      // a készletet érintő javítás előtt a régi könyvelés visszavonása (ha a raktárban már mozgott, itt megáll)
      try {
        applyAction('quality', before.data, a.data, user.displayName, new Date().toISOString()); // érvénytelen javítás itt megáll
      } catch (e) {
        return json({ error: (e as Error).message }, 400);
      }
      restock = Object.keys(ch).some(k => (stockFields as readonly string[]).includes(k));
      if (restock) await unsyncQualityStock(before as FieldItem<QualityCheck>, user.displayName);
    }
    const item = await actOnFieldItem(b.id, a.data, user.displayName, uuid(b.opId));
    if (restock || ['done', 'reopen'].includes(a.data.action)) await syncStock(item, user.displayName);
    // öntéstervi szerszámcsere-feladat: az állapot (elutasításnál az indoklás) visszakerül a Forma-előkészítésbe
    let warning: string | undefined;
    if (['progress', 'done', 'reopen', 'reject'].includes(a.data.action))
      await writeBackPrep(item, putState, req.url).catch(e => {
        console.error('Forma-előkészítés visszaírása:', e);
        warning = 'A feladat mentve, de a Forma-előkészítés nem frissült: ' + (e as Error).message;
      });
    return json({ item, warning });
  } catch (e) {
    return fail(e);
  }
}

/**
 * Tétel törlése a gépen. MEO: a raktári könyvelés ellenmozgással visszavonódik (ha a raktárban már mozgott, nem
 * törölhető). Karbantartás: végleges törlés; az öntéstervi szerszámcsere a Forma-előkészítésből is kikerül.
 */
export async function DELETE(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (!sameOrigin(req)) return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    const b = await body(req);
    const item = typeof b.id === 'string' ? await getFieldItem(b.id) : null;
    if (!item) return json({ error: 'A tétel nem található.' }, 404);
    if (item.kind === 'maintenance') {
      await hidePlanPrep(item, putState, req.url);
      await deleteFieldItem(item.id);
      console.log(`Karbantartási feladat törölve: ${itemCode(item)} (${user.displayName})`);
      return json({ ok: true });
    }
    if (item.kind !== 'quality') return json({ error: 'Ez a tétel nem törölhető.' }, 400);
    await unsyncQualityStock(item as FieldItem<QualityCheck>, user.displayName);
    await deleteFieldItem(item.id);
    console.log(`MEO-tétel törölve: ${itemCode(item)} (${user.displayName})`);
    return json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
