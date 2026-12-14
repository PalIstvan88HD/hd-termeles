// PDA-s termékfotó: a raktári készletlekérdezésből, a kamerával készült kép a cikkszám törzsadatához kerül.
// Ha a terméknek még nincs képe, azonnal ez lesz a képe; ha van, a meglévőt NEM cseréli: jóváhagyásra váró
// javaslat lesz belőle (webSuggestion, source: 'pda'), amit a gépen a Termékek listában lehet elfogadni.
import { env } from 'cloudflare:workers';
import { readWorkspace, siteUser } from '../../../../lib/server-workspace';
import { MAX_PHOTO_BYTES, limitedForm, photoContentType, readLimited } from '../../../../lib/photo-validation';
import { PUT as putState } from '../../state/route';

const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    if (Number(req.headers.get('content-length') ?? 0) > MAX_PHOTO_BYTES + 20000)
      return json({ error: 'A kép legfeljebb 2 MB lehet.' }, 413);
    const form = await limitedForm(req, MAX_PHOTO_BYTES + 20000);
    if (!form) return json({ error: 'A kép legfeljebb 2 MB lehet.' }, 413);
    const file = form.get('file'),
      sku = String(form.get('sku') ?? '').trim();
    if (!(file instanceof File) || !sku) return json({ error: 'Hiányzik a kép vagy a cikkszám.' }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const type = photoContentType(bytes);
    if (!type) return json({ error: 'JPEG, PNG vagy WebP kép tölthető fel, legfeljebb 2 MB.' }, 400);
    const find = (s: Awaited<ReturnType<typeof readWorkspace>>) =>
      s.catalog?.find(p => p.kind === 'product' && p.sku.trim().toLowerCase() === sku.toLowerCase());
    if (!find(await readWorkspace()))
      return json({ error: `A(z) ${sku} cikkszám nincs a Termékek között; előbb a gépen kell felvenni.` }, 404);
    const key = 'catalog-files/' + crypto.randomUUID();
    await env.BUCKET!.put(key, bytes, { httpMetadata: { contentType: type } });
    const at = new Date().toISOString();
    const attachment = { key, name: `PDA-foto-${sku}-${at.slice(0, 10)}.${type.split('/')[1]}`, type, size: bytes.length };
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await env
        .DB!.prepare('SELECT revision FROM workspace WHERE id=?')
        .bind('rotatech')
        .first<{ revision: number }>();
      const state = await readWorkspace();
      const p = find(state);
      if (!p) return json({ error: 'A termék közben törlődött.' }, 404);
      const replace = (p.attachments ?? []).some(a => a.type.startsWith('image/'));
      const next = replace
        ? {
            ...p,
            webSuggestion: {
              ...attachment,
              title: `PDA fotó · ${user.displayName} · ${at.slice(0, 16).replace('T', ' ')}`,
              page: new URL('/api/catalog/file?key=' + encodeURIComponent(key), req.url).href,
              score: 1,
              source: 'pda' as const,
            },
          }
        : { ...p, attachments: [attachment, ...(p.attachments ?? [])] };
      const r = await putState(
        new Request(new URL('/api/state', req.url), {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            patch: true,
            state: { catalog: state.catalog!.map(x => (x.id === p.id ? next : x)) },
            revision: row?.revision ?? 0,
            message: `${p.name} (${p.sku}): PDA fotó${replace ? ' – csere jóváhagyásra vár' : ' feltöltve'} (${user.displayName})`,
          }),
        }),
      );
      if (r.ok) return json({ status: replace ? 'pending' : 'saved' });
      if (r.status !== 409)
        throw Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? String(r.status));
    }
    return json({ error: 'Közben módosultak az adatok, próbáld újra.' }, 409);
  } catch (e) {
    return json({ error: 'A kép mentése nem sikerült: ' + (e as Error).message }, 500);
  }
}
