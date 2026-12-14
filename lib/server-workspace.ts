import { withCastingChecks } from './casting-checks-store';
import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../app/chatgpt-auth';
import seed from './seed.json';
import type { State } from './model';
export async function siteUser() {
  return (
    (await getChatGPTUser()) ?? (process.env.NODE_ENV === 'development' ? { displayName: 'Helyi ellenőrzés' } : null)
  );
}
/** Az utolsó beolvasott (revízióhoz kötött) állapotszöveg: a revízió csak mentéskor nő, így a ~35 darabos D1-olvasás
 * kérésenként elmarad. A szöveget tároljuk, nem az objektumot, hogy a hívók módosításai ne szennyezzék. */
let cached: { revision: number; text: string } | null = null;
export async function readPayload(payload: string, revision: number): Promise<State> {
  const m = JSON.parse(payload);
  if (!m.chunks) return withCastingChecks(m);
  if (cached?.revision === revision) return withCastingChecks(JSON.parse(cached.text));
  const r = await env
    .DB!.prepare('SELECT id,payload FROM workspace WHERE id LIKE ?')
    .bind(`state:${revision}:%`)
    .all<{ id: string; payload: string }>();
  const chunks = r.results.sort((a, b) => Number(a.id.split(':')[2]) - Number(b.id.split(':')[2]));
  if (chunks.length !== m.chunks) throw Error('Hiányos adatállapot');
  const text = chunks.map(x => x.payload).join('');
  cached = { revision, text };
  return withCastingChecks(JSON.parse(text));
}
export async function readWorkspace(): Promise<State> {
  const row = await env
    .DB!.prepare('SELECT payload,revision FROM workspace WHERE id=?')
    .bind('rotatech')
    .first<{ payload: string; revision: number }>();
  return row ? readPayload(row.payload, row.revision) : (seed as State);
}
