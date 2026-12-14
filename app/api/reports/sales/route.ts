import { budapestToday } from '../../../../lib/model';
import products from '../../../../lib/product-history.json';
import history from '../../../../lib/history.json';
import seed from '../../../../lib/seed.json';
import { siteUser, readWorkspace } from '../../../../lib/server-workspace';
import { productRange } from '../../../../lib/toplists';
import { mergeActuals } from '../../../../lib/report';
import { buildSalesReport } from '../../../../lib/sales-report';
export async function GET(req: Request) {
  if (!(await siteUser())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
  const asOf = budapestToday(),
    q = new URL(req.url).searchParams;
  try {
    const state = await readWorkspace(),
      records = productRange(
        products.records,
        state.imports,
        '0001-01-01',
        asOf,
        seed.imports.map(b => b.id),
      );
    const report = buildSalesReport(
      state,
      records,
      mergeActuals(history.records, state.imports),
      asOf,
      q.get('from') ?? '',
      q.get('to') ?? '',
      q.get('until') ?? '',
    );
    return Response.json({ report }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('Érvényes tényidőszak'))
      return Response.json({ error: e.message }, { status: 400 });
    console.error(e);
    return Response.json({ error: 'Az értékesítési kimutatás nem tölthető be. Próbáld újra.' }, { status: 500 });
  }
}
