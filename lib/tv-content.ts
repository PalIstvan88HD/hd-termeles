// Üzemi TV saját tartalmai: nagy kiírások (hirdetmények) és képdiák (pl. prezentáció képként mentett diái).
export type TvTone = 'info' | 'warning' | 'success' | 'celebration';
export type TvItem = {
  id: string;
  kind: 'announcement' | 'image';
  title: string;
  text?: string;
  tone: TvTone;
  /** Képdiánál az R2 tárolóban lévő kép kulcsa (tv-images/…). */
  imageKey?: string;
  /** Érvényesség (mindkét határ benne van); üresen mindig látszik. */
  from?: string;
  to?: string;
  active: boolean;
};
export const MAX_TV_ITEMS = 100;
export const toneLabels: Record<TvTone, string> = {
  info: 'Tájékoztatás',
  warning: 'Figyelem',
  success: 'Jó hír',
  celebration: 'Ünnep / köszöntés',
};
/** Az adott napon megjelenítendő saját tartalmak, a lista sorrendjében. */
export function activeTvItems(items: TvItem[] | undefined, date: string) {
  return (items ?? []).filter(i => i.active && (!i.from || i.from <= date) && (!i.to || i.to >= date));
}
export function validateTvItems(items: TvItem[] | undefined) {
  if (!items) return;
  const ids = new Set<string>();
  for (const i of items) {
    if (ids.has(i.id)) throw Error('Ismétlődő TV-tartalom.');
    ids.add(i.id);
    if (i.kind === 'image' && !i.imageKey?.startsWith('tv-images/')) throw Error('A képdiához kép kell.');
    if (i.kind === 'announcement' && !i.title.trim()) throw Error('A kiíráshoz cím kell.');
    if (i.from && i.to && i.from > i.to) throw Error('A TV-tartalom érvényességének vége a kezdete előtt van.');
  }
}
