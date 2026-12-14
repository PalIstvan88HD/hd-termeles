// MEO → raktár: az ellenőrzött termék a csarnokraktár készletébe kerül (tételazonosító: MEO-sorszám).
// Jóváhagyott (raktári gyűjtőbe sorolt) tételnél „Áttárolásra vár” feladat készül a késztermékraktárba; a javításra
// váró és a selejt tétel zárolt marad. A selejtgyűjtőben lezárt tétel a selejtraktárba kerül.
// Utólagos javításnál vagy törlésnél a könyvelés ellenmozgással visszavonódik (ha a raktárban még nem mozgatták).
import type { FieldItem, QualityCheck } from './field';
import type { WmsConfig } from './wms';
import {
  createTask,
  getConfig,
  lotBatches,
  patchTask,
  postMoves,
  progressTasks,
  reverseBatch,
  setLot,
  taskBySource,
} from './wms-store';
import { remaining, validateMove } from './wms';

const whOf = (config: WmsConfig, kind: string, fallback: string) =>
  config.warehouses.find(w => w.kind === kind)?.code ?? fallback;
export const lotOf = (item: Pick<FieldItem, 'no'>) => 'MEO-' + item.no;
/** A könyvelés kulcsa: az első változat „meo:<id>” (a régi tételekkel azonos), utána „meo:<id>:v<n>”. */
const sourceOf = (item: FieldItem<QualityCheck>) =>
  'meo:' + item.id + (item.data.stockRev ? ':v' + item.data.stockRev : '');

export async function syncQualityStock(item: FieldItem<QualityCheck>, by: string) {
  const q = item.data;
  if (!item.no || !q.qty) return;
  const config = await getConfig();
  const hall = whOf(config, 'production', 'CSARNOK'),
    finished = whOf(config, 'finished', 'KESZ'),
    scrap = whOf(config, 'scrap', 'SELEJT');
  const lot = lotOf(item),
    src = sourceOf(item),
    sku = q.sku || q.product,
    base = { sku, name: q.product, unit: 'db', lot, qty: q.qty, fromLoc: '', toLoc: '', taskId: '', manual: false };
  await postMoves(src, 'production', [{ ...base, fromWh: '', toWh: hall }], item.by, {
    at: item.createdAt,
    checkSource: false,
  });
  const blocked = q.queue !== 'warehouse';
  await setLot(lot, sku, blocked, src);
  if (!blocked)
    await createTask(
      {
        type: 'transfer',
        doc: lot,
        partner: '',
        fromWh: hall,
        toWh: finished,
        note: 'MEO-ellenőrzés: ' + new Date(item.createdAt).toLocaleString('hu-HU', { timeZone: 'Europe/Budapest' }),
        lines: [{ sku, name: q.product, unit: 'db', qty: q.qty, lot }],
      },
      'MEO',
      src,
    );
  if (q.queue === 'scrap' && q.status === 'done')
    await postMoves(src + ':scrap', 'scrap', [{ ...base, fromWh: hall, toWh: scrap }], by, {
      allowBlocked: true,
    }).catch(e => console.error('Selejt áttárolása:', e));
}

/**
 * A MEO-tétel raktári könyvelésének visszavonása (utólagos javítás vagy törlés előtt): ellenmozgás a saját kötegekre,
 * a még el nem kezdett áttárolási feladat visszavonása. Ha a raktárban már mozgatták, hibát ad (ott kell javítani).
 */
export async function unsyncQualityStock(item: FieldItem<QualityCheck>, by: string) {
  if (!item.no) return;
  const { own, foreign } = await lotBatches(lotOf(item), 'meo:' + item.id);
  if (foreign)
    throw Object.assign(
      Error(
        `${lotOf(item)} a raktárban már mozgott (áttárolás, kiadás vagy leltár). A termék, darabszám és minősítés ` +
          'ott javítható ellenmozgással; a többi mező itt is módosítható.',
      ),
      { status: 409 },
    );
  // a később könyvelt köteg (pl. selejtraktárba) visszavonása előbb
  for (const b of [...own].reverse()) await reverseBatch(b, by);
  const task = await taskBySource(sourceOf(item));
  if (task && (task.status === 'open' || task.status === 'ready')) {
    const at = new Date().toISOString();
    await patchTask(task.id, t =>
      t.status === 'open' || t.status === 'ready'
        ? {
            ...t,
            status: 'cancelled',
            updatedAt: at,
            events: [...t.events, { at, by, text: 'Visszavonva (a MEO-tétel módosult vagy törölve)' }],
          }
        : null,
    );
  }
}

/**
 * Raktári könyvelés a gépen (Minőségügy → MEO, raktári gyűjtő): a tétel áttárolási feladatának teljesítése
 * (csarnokraktár → késztermékraktár), ugyanúgy, mint a raktári PDA-n. Ha a feladat hiányzik (régi tétel), előbb létrehozza.
 */
export async function qualityBookTask(item: FieldItem<QualityCheck>, by: string) {
  let task = await taskBySource(sourceOf(item));
  if (!task || task.status === 'cancelled') {
    await syncQualityStock(item, by);
    task = await taskBySource(sourceOf(item));
  }
  return task;
}
/** A raktári gyűjtő tételéből még készletre könyvelhető mennyiség (a feladat hátraléka). */
export async function qualityBookRemaining(item: FieldItem<QualityCheck>) {
  const task = await taskBySource(sourceOf(item));
  if (!task || task.status === 'cancelled') return item.data.qty;
  return task.lines.reduce((n, l) => n + remaining(l), 0);
}
export async function bookQualityToStock(
  item: FieldItem<QualityCheck>,
  by: string,
  target: { toWh?: string; toLoc?: string; qty?: number } = {},
) {
  if (item.data.queue !== 'warehouse' || item.data.status === 'done')
    throw Object.assign(Error('Csak a raktári gyűjtő nyitott tétele könyvelhető készletre.'), { status: 400 });
  const task = await qualityBookTask(item, by);
  if (!task) throw Object.assign(Error('A tételhez nem készült raktári feladat (nincs sorszám vagy darab).'), { status: 400 });
  if (task.status === 'done') return [task];
  const config = await getConfig();
  const toWh = target.toWh || task.toWh,
    wh = config.warehouses.find(w => w.code === toWh);
  if (!wh || wh.kind === 'transit' || wh.kind === 'production' || wh.kind === 'raw')
    throw Object.assign(Error('Ide nem könyvelhető késztermék: ' + toWh), { status: 400 });
  const left = task.lines.reduce((n, l) => n + remaining(l), 0);
  const qty = target.qty ?? left;
  if (!(qty > 0) || qty > left + 0.0005)
    throw Object.assign(Error(`A könyvelhető mennyiség 1 és ${left} db között lehet.`), { status: 400 });
  // a feladat sorain végigosztva (egy MEO-tételnél jellemzően egy sor)
  let rest = qty;
  const lines = task.lines
    .filter(l => remaining(l) > 0)
    .map(l => {
      const take = Math.min(rest, remaining(l));
      rest -= take;
      return {
        sku: l.sku,
        name: l.name,
        unit: l.unit,
        lot: l.lot ?? '',
        qty: take,
        fromWh: task.fromWh,
        fromLoc: '',
        toWh,
        toLoc: target.toLoc ?? '',
        taskId: task.id,
        manual: true,
      };
    })
    .filter(l => l.qty > 0);
  const problem = validateMove('transfer', lines, config);
  if (problem) throw Object.assign(Error(problem), { status: 400 });
  const { moves } = await postMoves('meo-book:' + task.id + ':' + Date.now(), 'transfer', lines, by, {
    doc: task.doc,
    note: 'MEO raktári gyűjtőből könyvelve (gép) → ' + wh.name,
  });
  return progressTasks(moves, by);
}
