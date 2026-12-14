import { searchKey, type CatalogItem } from './catalog.ts';
import type { Plan } from './model';
export function planCardData(plan: Plan, items: CatalogItem[]) {
  const products = items.filter(p => p.kind === 'product');
  const product =
    products.find(p => p.id === plan.productId) ??
    (plan.sku ? products.find(p => searchKey(p.sku) === searchKey(plan.sku!)) : undefined) ??
    products.find(p => searchKey(p.name) === searchKey(plan.product));
  const tools = items.filter(p => p.kind === 'tool');
  const exact = plan.mold
    ? tools.find(t =>
        [t.sku, t.name, t.serialNumber, t.sku + ' · ' + t.name].some(v => v && searchKey(v) === searchKey(plan.mold)),
      )
    : undefined;
  const linked = product ? tools.filter(t => product.toolIds.includes(t.id)) : [];
  return {
    product,
    image: product?.attachments.find(a => a.type.startsWith('image/')),
    tools: exact ? [exact] : !plan.mold ? linked : [],
  };
}
