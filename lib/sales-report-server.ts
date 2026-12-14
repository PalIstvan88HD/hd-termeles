import { budapestToday } from './model';
import products from './product-history.json';
import history from './history.json';
import seed from './seed.json';
import { readWorkspace } from './server-workspace';
import { productRange } from './toplists';
import { mergeActuals } from './report';
import { buildSalesReport } from './sales-report';
export async function salesReportForRequest(req: Request) {
  const asOf = budapestToday(),
    q = new URL(req.url).searchParams,
    state = await readWorkspace(),
    records = productRange(
      products.records,
      state.imports,
      '0001-01-01',
      asOf,
      seed.imports.map(b => b.id),
    );
  return buildSalesReport(
    state,
    records,
    mergeActuals(history.records, state.imports),
    asOf,
    q.get('from') ?? '',
    q.get('to') ?? '',
    q.get('until') ?? '',
  );
}
