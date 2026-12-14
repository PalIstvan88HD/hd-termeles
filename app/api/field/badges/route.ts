// PDA-csempék számlálói: hány nyitott feladat van az egyes csempék alatt (a kezdőlap 30 mp-enként kéri le).
import { budapestToday } from '../../../../lib/model';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { env } from 'cloudflare:workers';
import { listLead } from '../../../../lib/lead-store';
import { recipeStatus } from '../../../../lib/lead';
import { listFieldItems } from '../../../../lib/field-store';
import { listCounts, listTasks, stockRows } from '../../../../lib/wms-store';
import { TRANSIT, transferGroups } from '../../../../lib/wms';
import type { FieldItem, MaintenanceTicket, QualityCheck } from '../../../../lib/field';
import { myTasks, toolChangeChecks } from '../../../../lib/quality-tasks';
import type { State } from '../../../../lib/model';

// a mai tervezett karok csak akkor olvasódnak újra, ha a munkaterület változott (a számlálót minden PDA 30 mp-enként kéri)
let armsCache = { key: '', arms: [] as string[], state: null as State | null };
async function plannedArms(day: string) {
  const row = await env.DB!.prepare('SELECT revision FROM workspace WHERE id=?').bind('rotatech').first<{ revision: number }>();
  const key = day + '|' + (row?.revision ?? 0);
  if (armsCache.key !== key) {
    const state = await readWorkspace();
    armsCache = { key, arms: [...new Set(state.plans.filter(p => p.date === day).map(p => p.arm))], state };
  }
  return armsCache;
}

export async function GET() {
  const user = await siteUser();
  if (!user) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  try {
    const now = new Date().toISOString();
    const day = budapestToday();
    const [quality, maintenance, tasks, counts, stock, cached, lead] = await Promise.all([
      listFieldItems('quality', now) as Promise<FieldItem<QualityCheck>[]>,
      listFieldItems('maintenance', now) as Promise<FieldItem<MaintenanceTicket>[]>,
      listTasks(true),
      listCounts(),
      stockRows(),
      plannedArms(day),
      listLead(day, day),
    ]);
    const armsToday = cached.arms,
      checks = toolChangeChecks(cached.state!, day).filter(c => !c.done && c.date <= day).length;
    // mai receptúra-ellenőrzés: a tervben szereplő, még nem ellenőrzött karok
    const recipe = recipeStatus(
      armsToday,
      lead.filter(r => r.kind === 'recipe') as never,
    ).missing.length;
    const openQ = (queue: string) => quality.filter(i => i.data.queue === queue && i.data.status !== 'done').length;
    const openM = maintenance.filter(i => !['done', 'rejected'].includes(i.data.status));
    const of = (type: string) => tasks.filter(t => t.type === type).length;
    const transit = new Set(stock.filter(r => r.wh === TRANSIT).map(r => r.loc)).size;
    return Response.json(
      {
        'w-tasks': transferGroups(tasks).length + of('issue') + of('ship') + of('receipt'),
        'w-in': of('receipt') + transit,
        'w-out': of('ship') + of('issue'),
        'w-count': counts.filter(c => c.status === 'open').length,
        recipe,
        afterwork: openQ('afterwork'),
        scrap: openQ('scrap'),
        tasks: openM.length,
        mine: openM.filter(i => i.by === user.displayName).length,
        daily: checks + myTasks(cached.state!.qualityTasks ?? [], user.displayName).length,
        toolchg: checks,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A számlálók nem tölthetők be.' }, { status: 500 });
  }
}
