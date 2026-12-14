import { cleanKey, type RawDemand } from './manufacturing';
import type { State } from './model';
export function sourceCustomers(source: RawDemand, state: State) {
  if (source.customer?.trim()) return [source.customer.trim()];
  const rows = state.manufacturing?.orders?.rows ?? [],
    matched = source.order
      ? rows.filter(r => r.order && cleanKey(r.order) === cleanKey(source.order!))
      : source.parentSku
        ? rows.filter(r => cleanKey(r.sku) === cleanKey(source.parentSku!))
        : [];
  return [
    ...new Map(matched.filter(r => r.customer?.trim()).map(r => [cleanKey(r.customer!), r.customer!.trim()])).values(),
  ];
}
