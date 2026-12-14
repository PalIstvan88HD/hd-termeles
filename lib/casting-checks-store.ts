import { env } from 'cloudflare:workers';
import type { State } from './model';
let setup: Promise<unknown> | undefined;
function ensure() {
  return (setup ??= env
    .DB!.prepare(
      'CREATE TABLE IF NOT EXISTS casting_checks (row_key TEXT PRIMARY KEY, checked INTEGER NOT NULL CHECK (checked IN (0,1)), updated_at TEXT NOT NULL)',
    )
    .run()
    .catch(e => {
      setup = undefined;
      throw e;
    }));
}
export async function writeCastingChecks(marks: Record<string, boolean>) {
  await ensure();
  const at = new Date().toISOString();
  await env.DB!.batch(
    Object.entries(marks).map(([key, checked]) =>
      env
        .DB!.prepare(
          'INSERT INTO casting_checks(row_key,checked,updated_at) VALUES (?,?,?) ON CONFLICT(row_key) DO UPDATE SET checked=excluded.checked,updated_at=excluded.updated_at',
        )
        .bind(key, checked ? 1 : 0, at),
    ),
  );
}
export async function withCastingChecks(state: State): Promise<State> {
  if (state.orderData?.active?.mode !== 'munka1') return state;
  await ensure();
  const rows = await env
    .DB!.prepare('SELECT row_key,checked FROM casting_checks')
    .all<{ row_key: string; checked: number }>();
  if (!rows.results.length) return state;
  const checked = { ...state.orderData.checked };
  for (const r of rows.results) checked[r.row_key] = !!r.checked;
  return { ...state, orderData: { ...state.orderData, checked } };
}
