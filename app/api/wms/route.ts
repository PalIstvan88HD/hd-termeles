// Raktár (PDA és gép): készlet, feladatok, mozgások, leltár, beállítások.
// GET ?view=meta|stock|tasks|moves|counts|lookup  ·  POST { action, ... }
import { z } from 'zod';
import { readWorkspace, siteUser } from '../../../lib/server-workspace';
import { ticketOf, validTicket } from '../../../lib/lead-store';
import { normText, searchMatch } from '../../../lib/field';
import {
  configInput,
  countDiffs,
  moveInput,
  picked,
  remaining,
  round,
  taskInput,
  TRANSIT,
  validateMove,
  type CountLine,
  type MoveLineInput,
  type WmsTask,
} from '../../../lib/wms';
import {
  approveCount,
  createTask,
  getConfig,
  getTask,
  listCounts,
  listMoves,
  listTasks,
  mergeCountLines,
  patchCount,
  patchTask,
  postMoves,
  progressTasks,
  requireRole,
  reverseBatch,
  roleKey,
  rolesOf,
  saveConfig,
  startCount,
  deleteCount,
  stockRows,
  stockView,
  blockedLots,
  batchMoves,
} from '../../../lib/wms-store';
import { syncQualityStock } from '../../../lib/wms-quality';
import { actOnFieldItem, getFieldItem, listFieldItems } from '../../../lib/field-store';
import type { FieldItem, QualityCheck } from '../../../lib/field';
import { likelyMaterial } from '../../../lib/material-stock';

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const fail = (e: unknown) => {
  const err = e as Error & { status?: number };
  if (!err.status) console.error(e);
  return json(
    {
      error: err.message || 'A művelet nem sikerült.',
      ...((err as { locked?: boolean }).locked ? { locked: true } : {}),
    },
    err.status ?? 400,
  );
};
const bad = (message: string) => Object.assign(Error(message), { status: 400 });
/** Jóváhagyói művelet: szerepkör ÉS műszakvezetői PIN (a belépési név szabadon választható, ezért önmagában nem véd). */
async function requireApprover(config: Awaited<ReturnType<typeof getConfig>>, by: string, req: Request) {
  requireRole(config, by, 'approver');
  if (!(await validTicket(ticketOf(req))))
    throw Object.assign(Error('Jóváhagyáshoz add meg a műszakvezetői PIN-kódot.'), { status: 403, locked: true });
}
const uuid = z.string().uuid();
/** Kézi készletjavítás a gépen: egy készletsor (cikk + raktár + tárhely + tétel) új mennyisége; 0 = a sor törlése. */
const adjustInput = z.object({
  opId: z.string().uuid(),
  sku: z.string().trim().min(1).max(80),
  name: z.string().trim().max(200).default(''),
  unit: z.string().trim().max(12).default('db'),
  lot: z.string().trim().max(80).default(''),
  wh: z.string().trim().min(1).max(40),
  loc: z.string().trim().max(40).default(''),
  qty: z.number().min(0).max(1e9),
  note: z.string().trim().max(300).default(''),
});
/** PDA-s készletkorrekció: eltérés (+ növel, − csökkent) egy raktárhelyen. */
const correctInput = adjustInput.omit({ qty: true }).extend({
  delta: z
    .number()
    .finite()
    .refine(v => v !== 0 && Math.abs(v) <= 1e6, 'Az eltérés nem lehet 0.'),
});

export async function GET(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  const q = new URL(req.url).searchParams;
  try {
    switch (q.get('view')) {
      case 'meta': {
        const [config, state] = await Promise.all([getConfig(), readWorkspace()]);
        // image: a termék fő képe a törzsadatból (a PDA készletkorrekciója mutatja); photoPending: PDA-fotó cseréje jóváhagyásra vár
        // stock: a legfrissebb készlet-Excel szerinti mennyiség (a keresés a nulla készletű tételeket is mutatja)
        const products = new Map<
          string,
          { sku: string; name: string; unit: string; image?: string; photoPending?: boolean; stock?: number | null }
        >();
        for (const p of state.catalog ?? [])
          if (p.kind === 'product' && p.sku) {
            const image = p.attachments?.find(a => a.type.startsWith('image/'))?.key;
            products.set(p.sku, {
              sku: p.sku,
              name: p.name,
              unit: 'db',
              ...(image ? { image } : {}),
              ...(p.webSuggestion?.source === 'pda' ? { photoPending: true } : {}),
            });
          }
        for (const r of state.manufacturing?.stock?.rows ?? [])
          if (!r.sku) continue;
          else if (products.has(r.sku)) products.get(r.sku)!.stock = r.qty;
          else products.set(r.sku, { sku: r.sku, name: r.name, unit: r.unit || 'db', stock: r.qty });
        return json({
          me: user.displayName,
          roles: rolesOf(config, user.displayName),
          config,
          products: [...products.values()],
        });
      }
      case 'stock':
        return json({ stock: await stockView() });
      case 'tasks':
        return json({ tasks: await listTasks(false, Number(q.get('days') ?? 14) || 14) });
      case 'moves':
        return json({
          moves: await listMoves(Math.min(2000, Number(q.get('limit') ?? 300) || 300), (q.get('q') ?? '').slice(0, 60)),
        });
      case 'counts':
        return json({ counts: await listCounts() });
      case 'lookup': {
        // vonalkód vagy beírt keresés egy mezőből: tétel (raklap / MEO-sorszám / sarzs), cikkszám, megnevezés;
        // ékezet- és kisbetűfüggetlen részleges egyezés, a pontos egyezések elöl (a PDA ezt választja ki magától)
        const code = normText(q.get('code') ?? '');
        if (code.length < 2) return json({ rows: [] });
        const [rows, blocked] = await Promise.all([stockRows(), blockedLots()]);
        const exact = (r: (typeof rows)[number]) => [r.lot, r.sku, r.name].some(v => normText(v) === code);
        const hit = rows
          .filter(r => searchMatch(r.lot + ' ' + r.sku + ' ' + r.name, code))
          .sort((a, b) => Number(exact(b)) - Number(exact(a)))
          .map(r => ({ ...r, blocked: !!r.lot && blocked.has(r.lot) }))
          .slice(0, 60);
        return json({ rows: hit });
      }
      default:
        return json({ error: 'Ismeretlen nézet.' }, 400);
    }
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return json({ error: 'Érvénytelen kérés.' }, 403);
  const by = user.displayName;
  try {
    const text = await req.text();
    if (text.length > 400_000) throw Object.assign(Error('Túl nagy kérés.'), { status: 413 });
    const b = JSON.parse(text) as Record<string, unknown>;
    const config = await getConfig();
    switch (b.action) {
      case 'move': {
        requireRole(config, by, 'store', 'approver');
        const p = moveInput.safeParse(b.move);
        if (!p.success) throw bad('Hiányos mozgás: ' + p.error.issues[0]?.path.join('.'));
        const problem = validateMove(p.data.type, p.data.lines, config);
        if (problem) throw bad(problem);
        const already = await batchMoves(p.data.opId);
        if (already.length) return json({ moves: already, duplicate: true, tasks: [] });
        // beérkezés igazolásakor a sor ahhoz az áttárolási feladathoz tartozik, amelyikből az áru elindult
        if (p.data.type === 'arrive') {
          const open = await listTasks(true);
          for (const l of p.data.lines)
            if (!l.taskId)
              l.taskId =
                open.find(
                  t =>
                    t.type === 'transfer' &&
                    t.lines.some(x => x.sku === l.sku && (!x.lot || x.lot === l.lot) && remaining(x) > 0),
                )?.id ?? '';
        }
        // a feladat sorainak hátralévő mennyisége előre ellenőrizve (túllépésnél semmi sem könyvelődik)
        const ids = [...new Set(p.data.lines.map(l => l.taskId).filter(Boolean))];
        for (const id of ids) {
          const t = await getTask(id);
          if (!t) throw bad('A feladat nem található.');
          if (p.data.type !== 'return' && (t.status === 'done' || t.status === 'cancelled'))
            throw bad(`A feladat már ${t.status === 'done' ? 'lezárult' : 'visszavont'}.`);
          if (['transfer', 'arrive', 'issue', 'receipt'].includes(p.data.type))
            for (const l of p.data.lines.filter(x => x.taskId === id)) {
              const need = round(
                t.lines
                  .filter(x => x.sku === l.sku && (!x.lot || !l.lot || x.lot === l.lot))
                  .reduce((n, x) => n + remaining(x), 0),
              );
              const asked = round(
                p.data.lines.filter(x => x.taskId === id && x.sku === l.sku).reduce((n, x) => n + x.qty, 0),
              );
              if (asked > need + 0.0005) throw bad(`${l.sku}: ${asked} több, mint a feladatban hátralévő ${need}.`);
            }
        }
        const { moves, duplicate } = await postMoves(p.data.opId, p.data.type, p.data.lines, by, {
          doc: p.data.doc,
          note: p.data.note,
          allowBlocked: p.data.type === 'scrap',
        });
        // indított áttárolás (úton), visszatárolás és felhasználás nem teljesíti a feladatot
        const counts = !duplicate && !['dispatch', 'return', 'consume'].includes(p.data.type);
        const tasks = counts ? await progressTasks(moves, by) : [];
        await closeQualityItems(tasks, by);
        return json({ moves, duplicate, tasks });
      }
      case 'task': {
        const p = taskInput.safeParse(b.task);
        if (!p.success) throw bad('Hiányos feladat: ' + p.error.issues[0]?.path.join('.'));
        return json({
          task: await createTask(p.data, by, '', uuid.safeParse(b.id).success ? (b.id as string) : undefined),
        });
      }
      case 'tasks': {
        // bizonylat-import (Excel): bizonylatonként egy feladat; ugyanaz a bizonylat nem jön létre kétszer
        const list = z.array(taskInput).max(500).safeParse(b.tasks);
        if (!list.success) throw bad('Hibás bizonylatlista.');
        const created: WmsTask[] = [];
        for (const t of list.data) created.push(await createTask(t, by, 'doc:' + t.type + ':' + t.doc));
        return json({ tasks: created });
      }
      case 'task-cancel': {
        const at = new Date().toISOString();
        return json({
          task: await patchTask(String(b.id), t =>
            t.status === 'done'
              ? null
              : { ...t, status: 'cancelled', updatedAt: at, events: [...t.events, { at, by, text: 'Visszavonva' }] },
          ),
        });
      }
      case 'pick': {
        // kiszállítás összekészítése: a kiszedett tételek a feladaton (a készlet a kiadáskor csökken)
        requireRole(config, by, 'store', 'approver');
        const picks = z
          .array(
            z.object({
              key: z.string(),
              lot: z.string().max(80),
              wh: z.string().max(40),
              loc: z.string().max(40),
              qty: z.number().positive(),
              manual: z.boolean().default(false),
            }),
          )
          .max(400)
          .safeParse(b.picks);
        if (!picks.success) throw bad('Hibás összekészítés.');
        const blocked = await blockedLots();
        const at = new Date().toISOString();
        const task = await patchTask(String(b.id), t => {
          if (t.type !== 'ship' && t.type !== 'issue') throw bad('Csak kiszállítás vagy anyagkiadás készíthető össze.');
          const lines = t.lines.map(l => ({ ...l, picks: [...l.picks] }));
          for (const p of picks.data) {
            const l = lines.find(x => x.key === p.key);
            if (!l) throw bad('Ismeretlen sor.');
            if (p.lot && blocked.has(p.lot)) throw bad(`${p.lot}: zárolt tétel, nem adható ki.`);
            l.picks.push({ lot: p.lot, wh: p.wh, loc: p.loc, qty: round(p.qty), manual: p.manual });
            if (picked(l) > remaining(l) + 0.0005) throw bad(`${l.sku}: több, mint a rendelt (hátralévő) mennyiség.`);
          }
          const ready = lines.every(l => remaining(l) <= 0.0005 || picked(l) >= remaining(l) - 0.0005);
          return {
            ...t,
            lines,
            status: ready ? 'ready' : 'open',
            updatedAt: at,
            events: [...t.events, { at, by, text: ready ? 'Kiadásra kész' : 'Összekészítés folyamatban' }],
          };
        });
        return json({ task });
      }
      case 'unpick': {
        const at = new Date().toISOString();
        return json({
          task: await patchTask(String(b.id), t => ({
            ...t,
            status: t.status === 'ready' ? 'open' : t.status,
            lines: t.lines.map(l => ({ ...l, picks: [] })),
            updatedAt: at,
            events: [...t.events, { at, by, text: 'Összekészítés törölve' }],
          })),
        });
      }
      case 'ship': {
        // kiadás: az összekészített mennyiség könyvelése; részszállításnál a maradék nyitva marad
        requireRole(config, by, 'store', 'approver');
        const opId = uuid.parse(b.opId);
        const task = await getTask(String(b.id));
        if (!task) throw bad('A feladat nem található.');
        const lines: MoveLineInput[] = task.lines.flatMap(l =>
          l.picks.map(p => ({
            sku: l.sku,
            name: l.name,
            unit: l.unit,
            lot: p.lot,
            qty: p.qty,
            fromWh: p.wh,
            fromLoc: p.loc,
            toWh: task.type === 'issue' ? task.toWh : '',
            toLoc: '',
            taskId: task.id,
            manual: p.manual,
          })),
        );
        if (!lines.length) throw bad('Nincs összekészített tétel.');
        const { moves, duplicate } = await postMoves(opId, task.type === 'issue' ? 'issue' : 'ship', lines, by, {
          doc: task.doc,
        });
        let updated = task;
        if (!duplicate) {
          [updated] = await progressTasks(moves, by);
          const at = new Date().toISOString();
          updated = await patchTask(task.id, t => ({
            ...t,
            lines: t.lines.map(l => ({ ...l, picks: [] })),
            updatedAt: at,
          }));
        }
        return json({ moves, duplicate, task: updated });
      }
      case 'correct': {
        // PDA: + / − korrekció a beolvasott tételre; leltárkorrekcióként könyvelődik (naplózva, ellenmozgással visszavonható)
        requireRole(config, by, 'store', 'approver');
        const p = correctInput.safeParse(b.correct);
        if (!p.success) throw bad(p.error.issues[0]?.message ?? 'Hiányos korrekció.');
        const a = p.data;
        const already = await batchMoves(a.opId);
        if (already.length) return json({ moves: already, duplicate: true });
        const w = config.warehouses.find(x => x.code === a.wh);
        if (!w || w.kind === 'transit') throw bad('Ismeretlen vagy úton lévő raktár: ' + a.wh);
        if (w.locations.length && !a.loc) throw bad(`${w.name}: tárhelyet is meg kell adni.`);
        if (a.loc && w.locations.length && !w.locations.includes(a.loc)) throw bad('Ismeretlen tárhely: ' + a.loc);
        const current = (await stockRows(a.sku))
          .filter(r => r.wh === a.wh && r.loc === a.loc && r.lot === a.lot)
          .reduce((n, r) => n + r.qty, 0);
        if (round(current + a.delta) < 0)
          throw bad(`Ezen a helyen csak ${round(current)} ${a.unit} van, ennél többet nem lehet levonni.`);
        const out = a.delta < 0;
        const { moves } = await postMoves(
          a.opId,
          'adjust',
          [
            {
              sku: a.sku,
              name: a.name,
              unit: a.unit,
              lot: a.lot,
              qty: Math.abs(round(a.delta)),
              fromWh: out ? a.wh : '',
              fromLoc: out ? a.loc : '',
              toWh: out ? '' : a.wh,
              toLoc: out ? '' : a.loc,
              taskId: '',
              manual: true,
            },
          ],
          by,
          { note: 'Készletkorrekció (PDA)' + (a.note ? ': ' + a.note : ''), allowBlocked: true },
        );
        return json({ moves, duplicate: false, qty: round(current + a.delta) });
      }
      case 'adjust': {
        // a különbség leltárkorrekcióként könyvelődik (mozgásnaplóban látszik, ellenmozgással visszavonható)
        await requireApprover(config, by, req);
        const p = adjustInput.safeParse(b.adjust);
        if (!p.success) throw bad('Hiányos készletsor: ' + p.error.issues[0]?.path.join('.'));
        const a = p.data;
        const already = await batchMoves(a.opId);
        if (already.length) return json({ moves: already, duplicate: true });
        const w = config.warehouses.find(x => x.code === a.wh);
        if (!w || w.kind === 'transit') throw bad('Ismeretlen vagy úton lévő raktár: ' + a.wh);
        if (w.locations.length && !a.loc) throw bad(`${w.name}: tárhelyet is meg kell adni.`);
        if (a.loc && w.locations.length && !w.locations.includes(a.loc)) throw bad('Ismeretlen tárhely: ' + a.loc);
        const current = (await stockRows(a.sku))
          .filter(r => r.wh === a.wh && r.loc === a.loc && r.lot === a.lot)
          .reduce((n, r) => n + r.qty, 0);
        const diff = round(a.qty - current);
        if (!diff) return json({ moves: [], duplicate: false });
        const out = diff < 0;
        const { moves } = await postMoves(
          a.opId,
          'adjust',
          [
            {
              sku: a.sku,
              name: a.name,
              unit: a.unit,
              lot: a.lot,
              qty: Math.abs(diff),
              fromWh: out ? a.wh : '',
              fromLoc: out ? a.loc : '',
              toWh: out ? '' : a.wh,
              toLoc: out ? '' : a.loc,
              taskId: '',
              manual: true,
            },
          ],
          by,
          { note: 'Kézi készletjavítás (gép)' + (a.note ? ': ' + a.note : ''), allowBlocked: true },
        );
        return json({ moves, duplicate: false });
      }
      case 'reverse': {
        await requireApprover(config, by, req);
        return json(await reverseBatch(String(b.batch), by));
      }
      case 'count-start': {
        requireRole(config, by, 'store', 'approver');
        const wh = String(b.wh ?? '');
        if (!config.warehouses.some(w => w.code === wh)) throw bad('Ismeretlen raktár.');
        return json({
          count: await startCount(
            wh,
            String(b.loc ?? ''),
            by,
            uuid.safeParse(b.id).success ? (b.id as string) : undefined,
          ),
        });
      }
      case 'count-save':
      case 'count-submit': {
        requireRole(config, by, 'store', 'approver');
        const lines = z
          .array(
            z.object({
              key: z.string().max(240),
              sku: z.string().min(1).max(80),
              name: z.string().max(200),
              unit: z.string().max(12),
              lot: z.string().max(80),
              loc: z.string().max(40),
              counted: z.number().min(0).max(1e9).nullable(),
              found: z.boolean(),
              manual: z.boolean(),
            }),
          )
          .max(3000)
          .safeParse(b.lines ?? []);
        if (!lines.success) throw bad('Hibás leltársorok.');
        const at = new Date().toISOString();
        return json({
          count: await patchCount(String(b.id), c => {
            if (c.status !== 'open') throw bad('A leltár már be van küldve.');
            const merged = mergeCountLines(c.lines, lines.data as CountLine[]);
            const submit = b.action === 'count-submit';
            return {
              ...c,
              lines: merged,
              status: submit ? 'submitted' : 'open',
              updatedAt: at,
              events: submit ? [...c.events, { at, by, text: 'Beküldve jóváhagyásra' }] : c.events,
            };
          }),
        });
      }
      case 'count-recount': {
        await requireApprover(config, by, req);
        const at = new Date().toISOString();
        const keys = new Set(z.array(z.string()).parse(b.keys ?? []));
        return json({
          count: await patchCount(String(b.id), c => ({
            ...c,
            status: 'open',
            round: c.round + 1,
            lines: c.lines.map(l => (keys.size === 0 || keys.has(l.key) ? { ...l, counted: null } : l)),
            updatedAt: at,
            events: [...c.events, { at, by, text: 'Visszaszámlálás kérve' + (keys.size ? ` (${keys.size} sor)` : '') }],
          })),
        });
      }
      case 'count-approve': {
        await requireApprover(config, by, req);
        return json({ count: await approveCount(String(b.id), by) });
      }
      case 'count-cancel': {
        await requireApprover(config, by, req);
        const at = new Date().toISOString();
        return json({
          count: await patchCount(String(b.id), c =>
            c.status === 'approved'
              ? null
              : { ...c, status: 'cancelled', updatedAt: at, events: [...c.events, { at, by, text: 'Elvetve' }] },
          ),
        });
      }
      case 'count-delete': {
        await requireApprover(config, by, req);
        await deleteCount(String(b.id));
        return json({ ok: true });
      }
      case 'count-diffs': {
        const count = (await listCounts()).find(c => c.id === b.id);
        if (!count) throw bad('A leltár nem található.');
        return json({ diffs: countDiffs(count, await stockRows()) });
      }
      case 'config': {
        await requireApprover(config, by, req);
        const p = configInput.safeParse(b.config);
        if (!p.success) throw bad(p.error.issues[0]?.message ?? 'Hibás beállítás.');
        const roles = Object.fromEntries(Object.entries(p.data.roles).map(([k, v]) => [roleKey(k), v]));
        // raktár felvétele / törlése: egyedi kód; törölni csak üres, feladat nélküli raktárt lehet
        const codes = p.data.warehouses.map(w => w.code);
        if (new Set(codes).size !== codes.length) throw bad('Két raktárnak nem lehet ugyanaz a kódja.');
        for (const k of ['production', 'finished'] as const)
          if (!p.data.warehouses.some(w => w.kind === k))
            throw bad(`Legalább egy ${k === 'production' ? 'csarnok (gyártás)' : 'késztermék'} raktár kell.`);
        const removed = config.warehouses.filter(w => !codes.includes(w.code)).map(w => w.code);
        if (removed.length) {
          if (removed.includes(TRANSIT)) throw bad('Az Úton raktár nem törölhető.');
          const stock = await stockRows();
          const open = await listTasks(true);
          for (const code of removed) {
            const n = stock.filter(r => r.wh === code && Math.abs(r.qty) > 0.0005).length;
            if (n) throw bad(`${code}: a raktárban készlet van (${n} tétel), előbb át kell tárolni.`);
            if (open.some(t => t.fromWh === code || t.toWh === code))
              throw bad(`${code}: nyitott raktári feladat hivatkozik rá, előbb zárd le vagy vond vissza.`);
          }
        }
        const gone = [...new Set([...(config.removed ?? []), ...removed])].filter(c => !codes.includes(c));
        return json({ config: await saveConfig({ ...p.data, roles, removed: gone }) });
      }
      case 'opening': {
        // nyitókészlet a legutóbbi készletlistából (egyszer), és a nyitott MEO-tételek átvétele
        await requireApprover(config, by, req);
        const state = await readWorkspace();
        const file = state.manufacturing?.stock;
        if (!file?.rows.length) throw bad('Nincs betöltött készletlista (Adatimport → Készlet).');
        const raw = config.warehouses.find(w => w.kind === 'raw')?.code ?? 'ALAP',
          finished = config.warehouses.find(w => w.kind === 'finished')?.code ?? 'KESZ';
        const lines: MoveLineInput[] = file.rows
          .filter(r => r.sku && (r.qty ?? 0) > 0)
          .map(r => ({
            sku: r.sku,
            name: r.name,
            unit: r.unit || 'db',
            lot: '',
            qty: r.qty!,
            fromWh: '',
            fromLoc: '',
            toWh: likelyMaterial(r) ? raw : finished,
            toLoc: '',
            taskId: '',
            manual: false,
          }));
        const res = await postMoves('opening:' + file.id, 'opening', lines, by, {
          doc: file.name,
          note: 'Nyitókészlet: ' + file.name,
          checkSource: false,
        });
        const open = (await listFieldItems('quality', new Date().toISOString())) as FieldItem<QualityCheck>[];
        for (const item of open) await syncQualityStock(item, by).catch(e => console.error('MEO-tétel átvétele:', e));
        return json({ moves: res.moves.length, duplicate: res.duplicate, quality: open.length });
      }
      default:
        return json({ error: 'Ismeretlen művelet.' }, 400);
    }
  } catch (e) {
    return fail(e);
  }
}

/** A MEO-ból indult áttárolás lezárulásakor a MEO-tétel is „Raktárban” állapotba kerül. */
async function closeQualityItems(tasks: WmsTask[], by: string) {
  for (const t of tasks)
    if (t.status === 'done' && t.source.startsWith('meo:')) {
      const id = t.source.slice(4).split(':')[0]; // „meo:<id>” vagy „meo:<id>:v<n>”
      const item = await getFieldItem(id);
      if (item && (item.data as QualityCheck).status !== 'done')
        await actOnFieldItem(id, { action: 'done', note: 'áttárolva: ' + t.toWh }, by, 'wms-' + t.id).catch(e =>
          console.error('MEO-tétel lezárása:', e),
        );
    }
}
