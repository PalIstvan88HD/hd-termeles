// PDA „Napi feladataim” és szerszámcserék: a kolléga minőségügyi feladatai és az öntéstervből jövő szerszámcserék
// első darabjai; készre jelentés megjegyzéssel. A mentés az állapot-PUT-on megy át (revízióvédelem, napló).
import { budapestToday } from '../../../lib/model';
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { readWorkspace, siteUser } from '../../../lib/server-workspace';
import { completeTask, myTasks, toolChangeChecks } from '../../../lib/quality-tasks';
import { PUT as putState } from '../state/route';

const json = (body: unknown, status = 200) => Response.json(body, { status });
const today = budapestToday;

export async function GET() {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  try {
    const state = await readWorkspace();
    return json({
      me: user.displayName,
      today: today(),
      tasks: myTasks(state.qualityTasks ?? [], user.displayName),
      toolChanges: toolChangeChecks(state, today()),
    });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
}

const input = z.object({ id: z.string().min(1).max(200), note: z.string().trim().max(2000).default('') });
export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return json({ error: 'Érvénytelen kérés.' }, 403);
  const v = input.safeParse(await req.json().catch(() => null));
  if (!v.success) return json({ error: 'Hibás kérés.' }, 400);
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await env
        .DB!.prepare('SELECT revision FROM workspace WHERE id=?')
        .bind('rotatech')
        .first<{ revision: number }>();
      const state = await readWorkspace();
      const qualityTasks = completeTask(state, v.data.id, user.displayName, v.data.note, today());
      if (qualityTasks === (state.qualityTasks ?? [])) return json({ ok: true });
      const r = await putState(
        new Request(new URL('/api/state', req.url), {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            patch: true,
            state: { qualityTasks },
            revision: row?.revision ?? 0,
            message: `Minőségügyi feladat kész (PDA, ${user.displayName}): ${qualityTasks.find(t => t.id === v.data.id || t.source === v.data.id)?.title ?? v.data.id}`,
          }),
        }),
      );
      if (r.ok) return json({ ok: true });
      if (r.status !== 409)
        throw Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? String(r.status));
    }
    return json({ error: 'Közben módosultak az adatok, próbáld újra.' }, 409);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
}
