// Öntéstervi szerszámcserék → karbantartási feladatok (forma előkészítése és csere), és vissza:
//  - minden tervtétel, amelynél szerszámcsere van (a Forma-előkészítés listáján is szerepel), tegnaptól a következő
//    7 napig feladat lesz a Hibabejelentések / karbantartói listán, határidővel (a csere napja);
//  - ha a terv megváltozik (nap, kar, termék, forma), a feladat követi; ha a csere kikerül a tervből, a feladat
//    „Elutasítva” állapotba kerül indoklással;
//  - ha a Forma-előkészítésben „Előkészítve” lett, a feladat kész; és fordítva: ha a karbantartó a feladatot
//    elkezdi / késznek jelöli, az öntéstervben is „Folyamatban” / „Előkészítve” lesz.
import { dateAdd } from './model';
import { env } from 'cloudflare:workers';
import type { Plan, State } from './model';
import {
  applyAction,
  newMaintenanceTicket,
  type FieldItem,
  type MaintenanceTicket,
  type MaintenancePriority,
} from './field';
import { createFieldItem, maxRank, patchFieldItem, sourcedItems } from './field-store';
import { readWorkspace } from './server-workspace';
import { activeToolChanges, toolChangeWindow } from './preparation';

const SYSTEM = 'Öntésterv';
const dayShift = dateAdd;
const huDay = (d: string) =>
  new Date(d + 'T12:00:00Z').toLocaleDateString('hu-HU', { month: 'short', day: 'numeric', weekday: 'short' });

/** A tervtételből képzett feladat-adatok (ezeket hasonlítjuk össze, ha a terv változik). */
export function planTaskFields(p: Plan, today: string) {
  return {
    category: 'mold' as const,
    asset: p.mold || p.product,
    faultType: 'Szerszámcsere – forma előkészítése',
    description:
      `${huDay(p.date)} · ${p.arm} · ${p.side}: ${p.product}` +
      (p.mold ? ` · forma: ${p.mold}` : '') +
      (p.note && !/^Automatikus|^Termelés szerint/.test(p.note) ? ` · ${p.note}` : ''),
    due: p.date,
    priority: (p.date <= dayShift(today, 1) ? 'high' : 'normal') as MaintenancePriority,
  };
}
/** Mely tervtételekből kell feladat (szerszámcsere, nem rejtett, tegnaptól +7 napig). */
export function planTaskPlans(state: Pick<State, 'plans'>, today: string) {
  const { from, to } = toolChangeWindow(today);
  return activeToolChanges(state.plans, from, to);
}
const prepStatus = (prep: string) => (prep === 'Előkészítve' ? 'done' : prep === 'Folyamatban' ? 'progress' : null);

/**
 * Egy meglévő feladat igazítása a tervhez (tiszta függvény): null = nincs változás.
 * `plan` hiánya azt jelenti, hogy a csere kikerült a tervből.
 */
export function reconcile(
  t: MaintenanceTicket,
  plan: Plan | undefined,
  today: string,
  at: string,
): MaintenanceTicket | null {
  const closed = t.status === 'done' || t.status === 'rejected';
  if (!plan) {
    if (closed) return null;
    return applyAction(
      'maintenance',
      t,
      { action: 'reject', note: 'A szerszámcsere kikerült az öntéstervből.' },
      SYSTEM,
      at,
    );
  }
  let next = t,
    changed = false;
  const f = planTaskFields(plan, today);
  if (f.description !== t.description || f.due !== t.due || f.asset !== t.asset) {
    next = {
      ...next,
      description: f.description,
      due: f.due,
      asset: f.asset,
      events: [...next.events, { at, by: SYSTEM, text: 'Az öntéstervben módosult: ' + f.description }],
    };
    changed = true;
  }
  const want = prepStatus(plan.prep);
  if (want === 'done' && next.status !== 'done') {
    next = applyAction('maintenance', next, { action: 'done', note: 'Előkészítve (Forma-előkészítés)' }, SYSTEM, at);
    changed = true;
  } else if (want === 'progress' && (next.status === 'new' || next.status === 'queued')) {
    next = applyAction('maintenance', next, { action: 'progress' }, SYSTEM, at);
    next = { ...next, assignee: t.assignee }; // a rendszer nem felelős
    changed = true;
  }
  return changed ? next : null;
}

let last = { at: 0, key: '' };
/** Az öntéstervi feladatok szinkronizálása (legfeljebb percenként, illetve ha a terv változott). */
export async function syncPlanTasks(today: string) {
  const row = await env
    .DB!.prepare('SELECT revision FROM workspace WHERE id=?')
    .bind('rotatech')
    .first<{ revision: number }>();
  const key = `${row?.revision ?? 0}|${today}`;
  if (key === last.key && Date.now() - last.at < 60_000) return;
  last = { at: Date.now(), key };
  const state = await readWorkspace();
  const wanted = planTaskPlans(state, today),
    byId = new Map(state.plans.map(p => [p.id, p])),
    existing = await sourcedItems('plan:');
  const has = new Set(existing.map(i => (i.data as MaintenanceTicket).source));
  let rank = await maxRank();
  for (const p of wanted) {
    if (has.has('plan:' + p.id)) continue;
    const at = new Date().toISOString();
    const f = planTaskFields(p, today);
    const t = {
      ...newMaintenanceTicket({ ...f, photos: [] }, SYSTEM, at, ++rank),
      source: 'plan:' + p.id,
      events: [{ at, by: SYSTEM, text: 'Automatikusan létrehozva az öntéstervből (szerszámcsere)' }],
    };
    const s = prepStatus(p.prep);
    await createFieldItem('maintenance', s ? { ...t, status: s } : t, SYSTEM, 'plan-' + p.id);
  }
  for (const item of existing) {
    const t = item.data as MaintenanceTicket,
      plan = byId.get(t.source!.slice(5));
    const valid = plan && plan.change && !plan.prepHidden ? plan : undefined;
    // a régebbi, már lezárt napokat nem bántjuk
    if (!valid && plan && plan.date < dayShift(today, -1)) continue;
    await patchFieldItem(item.id, i => reconcile(i.data as MaintenanceTicket, valid, today, new Date().toISOString()));
  }
}

/** Karbantartói művelet visszaírása az öntéstervbe (Forma-előkészítés állapota). */
export async function writeBackPrep(
  item: FieldItem,
  put: (req: Request) => Promise<Response>,
  url: string,
): Promise<void> {
  const t = item.data as MaintenanceTicket;
  if (!t.source?.startsWith('plan:')) return;
  const prep =
    t.status === 'done'
      ? 'Előkészítve'
      : t.status === 'progress'
        ? 'Folyamatban'
        : t.status === 'new'
          ? 'Előkészítendő'
          : null;
  // elutasításnál az állapot marad, de a Forma-előkészítésben látszik az indoklás
  const rejected = t.status === 'rejected' ? t.doneNote || 'indoklás nélkül' : undefined;
  if (!prep && rejected === undefined) return;
  await patchPlan(t.source.slice(5), put, url, plan =>
    (prep ?? plan.prep) === plan.prep && plan.prepRejected === rejected
      ? null
      : {
          plan: { ...plan, prep: prep ?? plan.prep, prepRejected: rejected },
          message:
            `Forma-előkészítés (karbantartás, HB-${item.no}): ${plan.date} ${plan.arm} ${plan.product} → ` +
            (rejected !== undefined ? 'elutasítva: ' + rejected : prep),
        },
  );
}

/** Egy tervtétel módosítása revízióval, ütközésnél újrapróbálva; `change` null = nincs teendő. */
async function patchPlan(
  id: string,
  put: (req: Request) => Promise<Response>,
  url: string,
  change: (plan: Plan) => { plan: Plan; message: string } | null,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await env
      .DB!.prepare('SELECT revision FROM workspace WHERE id=?')
      .bind('rotatech')
      .first<{ revision: number }>();
    const state = await readWorkspace();
    const plan = state.plans.find(p => p.id === id);
    const next = plan && change(plan);
    if (!next) return;
    const r = await put(
      new Request(new URL('/api/state', url), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          patch: true,
          state: { plans: state.plans.map(p => (p.id === id ? next.plan : p)) },
          revision: row?.revision ?? 0,
          message: next.message,
        }),
      }),
    );
    if (r.ok) return;
    if (r.status !== 409) throw Error('Az öntésterv nem frissíthető (' + r.status + ').');
  }
  throw Error('Az öntésterv közben többször módosult. Próbáld újra.');
}

/**
 * Öntéstervi szerszámcsere-feladat törlésekor a csere kikerül a Forma-előkészítés listájából is (prepHidden),
 * különben a következő szinkron újra létrehozná. Az „Öntésterv frissítése” visszahozza.
 */
export async function hidePlanPrep(item: FieldItem, put: (req: Request) => Promise<Response>, url: string) {
  const t = item.data as MaintenanceTicket;
  if (!t.source?.startsWith('plan:')) return;
  await patchPlan(t.source.slice(5), put, url, plan =>
    plan.prepHidden
      ? null
      : {
          plan: { ...plan, prepHidden: true },
          message: `Karbantartási feladat törölve (HB-${item.no}): ${plan.date} ${plan.arm} ${plan.product} kikerült a Forma-előkészítésből`,
        },
  );
}
