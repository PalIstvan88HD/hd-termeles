// PDA › Karbantartás › Öntőszerszám létrehozása (lib/pda-tool.ts). GET: tárhelyek, termékek és meglévő formák a
// választólistákhoz; POST (multipart): formaszám, cikkszámok, fotó, tárhely, súly, megjegyzés.
import { env } from 'cloudflare:workers';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { MAX_PHOTO_BYTES, limitedForm, photoContentType, readLimited } from '../../../../lib/photo-validation';
import { registerPdaTool } from '../../../../lib/pda-tool';
import { locationLabel, sortCodes, storageOf } from '../../../../lib/tool-storage';
import { PUT as putState } from '../../state/route';

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function GET() {
  if (!(await siteUser())) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  const state = await readWorkspace();
  const storage = storageOf(state.toolStorage),
    catalog = state.catalog ?? [];
  return json({
    locations: sortCodes(storage.locations).map(l => locationLabel(storage, l.id)),
    products: catalog.filter(p => p.kind === 'product' && p.sku).map(p => ({ sku: p.sku, name: p.name })),
    tools: catalog
      .filter(t => t.kind === 'tool' && /^\d{4}$/.test(t.sku.trim()))
      .map(t => ({ number: t.sku.trim(), name: t.name, skus: catalog.filter(p => p.toolIds.includes(t.id)).map(p => p.sku) })),
  });
}

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES + 50000)
      return json({ error: 'A kép legfeljebb 2 MB lehet.' }, 413);
    const form = await limitedForm(req, MAX_PHOTO_BYTES + 50000);
    if (!form) return json({ error: 'A kép legfeljebb 2 MB lehet.' }, 413);
    const text = (k: string, max: number) => String(form.get(k) ?? '').slice(0, max);
    const file = form.get('file');
    if (!(file instanceof File)) return json({ error: 'Készíts fényképet a szerszámról.' }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = photoContentType(bytes);
    if (!type) return json({ error: 'JPEG, PNG vagy WebP kép tölthető fel, legfeljebb 2 MB.' }, 400);
    const weight = Number(text('weight', 20).replace(',', '.'));
    const input = {
      number: text('number', 10),
      skus: text('skus', 4000).split(/[\s,;]+/),
      location: text('location', 200),
      weightKg: Number.isFinite(weight) && weight > 0 && weight < 100000 ? weight : null,
      note: text('note', 1500),
    };
    // ellenőrzés a feltöltés előtt (hibás formaszám / cikkszám / tárhely)
    registerPdaTool(await readWorkspace(), input, user.displayName, new Date().toISOString());
    const key = 'catalog-files/' + crypto.randomUUID();
    await env.BUCKET!.put(key, bytes, { httpMetadata: { contentType: type } });
    const photo = { key, name: `ontoforma-${input.number}-${Date.now()}.${type.split('/')[1]}`, type, size: bytes.length };
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await env
        .DB!.prepare('SELECT revision FROM workspace WHERE id=?')
        .bind('rotatech')
        .first<{ revision: number }>();
      const r0 = registerPdaTool(await readWorkspace(), { ...input, photo }, user.displayName, new Date().toISOString());
      const r = await putState(
        new Request(new URL('/api/state', req.url), {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            patch: true,
            state: { catalog: r0.state.catalog, ...(r0.state.toolStorage ? { toolStorage: r0.state.toolStorage } : {}) },
            revision: row?.revision ?? 0,
            message: r0.message,
          }),
        }),
      );
      if (r.ok) return json({ created: r0.created, message: r0.message });
      if (r.status !== 409)
        throw Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? String(r.status));
    }
    return json({ error: 'Közben módosultak az adatok, próbáld újra.' }, 409);
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
}
