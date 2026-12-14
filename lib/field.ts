// Telefonos terepi munka: MEO (futó minőségellenőrzés) és karbantartási hibabejelentés.
// Ezek az adatok nem a nagy munkaterület-állapotban, hanem külön adatbázistáblában vannak (lib/field-store.ts),
// így a telefon csak a saját kis rekordjait küldi, és több kolléga egyszerre is rögzíthet ütközés nélkül.
import { z } from 'zod';

export type FieldKind = 'quality' | 'maintenance';
/** tag: 'label' = a termékcímke fotója (az egyedi azonosítóhoz) */
export type FieldPhoto = { key: string; at: string; tag?: 'label' };
export type FieldMessage = { at: string; by: string; text: string };
export type FieldEvent = { at: string; by: string; text: string };

// ---------------- MEO ----------------
/** Jó → raktári gyűjtő; Javításra vár → utómunka gyűjtő; Rossz → selejt gyűjtő. */
export type QualityResult = 'ok' | 'repair' | 'scrap';
/** Melyik gyűjtőben van most a tétel (a javított termék a raktári gyűjtőbe kerül). */
export type QualityQueue = 'warehouse' | 'afterwork' | 'scrap';
export type FieldStatus = 'open' | 'progress' | 'done';
export type QualityCheck = {
  sku: string;
  /** a termék egyedi azonosítója a címkéről (pl. D12723/1//1); hosszú távon tárolva, kereshető */
  serial?: string;
  /** selejt súlya kg-ban (SharePoint „SelejtSuly”) */
  scrapKg?: number;
  product: string;
  qty: number;
  result: QualityResult;
  defect: string;
  note: string;
  team: string; // csapat neve (üres, ha nincs)
  people: string[]; // a gyártó kolléga(k)
  photos: FieldPhoto[];
  queue: QualityQueue;
  status: FieldStatus;
  repaired?: boolean;
  /** a raktári könyvelés változata: készletet érintő utólagos módosításnál nő (új köteg és feladat) */
  stockRev?: number;
  /** vezetői prioritás és határidő (gépen felvitt vagy utólag beállított feladatnál) */
  priority?: MaintenancePriority;
  due?: string;
  messages: FieldMessage[];
  events: FieldEvent[];
};
export const qualityResults: { key: QualityResult; label: string; hint: string; queue: QualityQueue }[] = [
  { key: 'ok', label: 'Jó', hint: 'Hibátlan, mehet a raktárba', queue: 'warehouse' },
  { key: 'repair', label: 'Javításra vár', hint: 'Többletmunkával javítható – utómunka', queue: 'afterwork' },
  { key: 'scrap', label: 'Rossz', hint: 'Nem javítható – selejtezés', queue: 'scrap' },
];
export const queueLabels: Record<QualityQueue, string> = {
  warehouse: 'Raktári gyűjtő',
  afterwork: 'Utómunka gyűjtő',
  scrap: 'Selejt gyűjtő',
};
/** A gyűjtő műveletei (a státusz-átmenet felirata). */
export const queueActions: Record<QualityQueue, { progress?: string; done: string; doneState: string }> = {
  warehouse: { done: 'Átvettem a raktárba', doneState: 'Raktárban' },
  afterwork: { progress: 'Elkezdtem javítani', done: 'Kijavítva', doneState: 'Kijavítva → raktári gyűjtő' },
  scrap: { done: 'Selejtraktárba került', doneState: 'Selejtraktárban' },
};
export const commonDefects = [
  'Beégés / elszíneződés',
  'Vékony fal / lyuk',
  'Deformáció',
  'Buborék / zárvány',
  'Sorja, tisztítatlan perem',
  'Hiányos kitöltés',
  'Méreteltérés',
  'Sérülés (szállítás, mozgatás)',
  'Egyéb',
];

// ---------------- Karbantartás ----------------
export type MaintenanceCategory = 'hand-tool' | 'machine' | 'mold' | 'other';
export type MaintenanceStatus = 'new' | 'queued' | 'progress' | 'done' | 'rejected';
export type MaintenancePriority = 'urgent' | 'high' | 'normal' | 'low';
export type MaintenanceTicket = {
  category: MaintenanceCategory;
  asset: string; // pl. Ferry-2, szerszám neve, kézi szerszám megnevezése
  faultType: string;
  description: string;
  photos: FieldPhoto[];
  status: MaintenanceStatus;
  priority: MaintenancePriority;
  rank: number; // a vezető sorrendje (kisebb = előbb)
  assignee: string;
  doneNote: string;
  /** határidő (ÉÉÉÉ-HH-NN) */
  due?: string;
  /** automatikusan létrehozott feladat forrása, pl. „plan:<tervtétel>” (szerszámcsere az öntéstervből) */
  source?: string;
  messages: FieldMessage[];
  events: FieldEvent[];
};
export const maintenanceCategories: { key: MaintenanceCategory; label: string }[] = [
  { key: 'machine', label: 'Öntőgép' },
  { key: 'mold', label: 'Öntőforma' },
  { key: 'hand-tool', label: 'Kézi szerszám' },
  { key: 'other', label: 'Egyéb' },
];
export const faultTypes = [
  'Mechanikai hiba',
  'Elektromos hiba',
  'Pneumatika / hidraulika',
  'Fűtés / gáz / égő',
  'Szivárgás',
  'Kopás, törés',
  'Vezérlés / szenzor',
  'Biztonsági probléma',
  'Egyéb',
];
export const statusLabels: Record<MaintenanceStatus, string> = {
  new: 'Új',
  queued: 'Ütemezve',
  progress: 'Folyamatban',
  done: 'Kész',
  rejected: 'Elutasítva',
};
export const priorityLabels: Record<MaintenancePriority, string> = {
  urgent: 'Sürgős',
  high: 'Magas',
  normal: 'Normál',
  low: 'Alacsony',
};
export const priorityOrder: MaintenancePriority[] = ['urgent', 'high', 'normal', 'low'];

// ---------------- Rekord és bemenetek ----------------
export type FieldItem<T = QualityCheck | MaintenanceTicket> = {
  id: string;
  kind: FieldKind;
  no: number; // emberi sorszám (MEO-123, HB-45)
  createdAt: string;
  updatedAt: string;
  by: string;
  data: T;
  /** csak a telefonon: még nincs elküldve a szervernek */
  pending?: boolean;
};
export const itemCode = (i: Pick<FieldItem, 'kind' | 'no'>) =>
  (i.kind === 'quality' ? 'MEO-' : 'HB-') + (i.no || '? (telefonon vár)');

const text = (max: number) => z.string().trim().max(max);
const photo = z.object({
  key: z.string().regex(/^field-photos\/[a-f0-9-]{36}$/),
  at: z.string().max(40),
  tag: z.literal('label').optional(),
});
export const qualityInput = z.object({
  sku: text(100),
  serial: text(80).optional(),
  product: text(300),
  qty: z.number().int().min(1).max(100000),
  result: z.enum(['ok', 'repair', 'scrap']),
  defect: text(200),
  note: text(2000),
  team: text(200),
  people: z.array(text(120)).max(10),
  photos: z.array(photo).max(8),
  priority: z.enum(['urgent', 'high', 'normal', 'low']).optional(),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export const maintenanceInput = z.object({
  category: z.enum(['hand-tool', 'machine', 'mold', 'other']),
  asset: text(200),
  faultType: text(100),
  description: text(3000).min(3),
  photos: z.array(photo).max(8),
  priority: z.enum(['urgent', 'high', 'normal', 'low']).optional(),
  due: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  assignee: text(120).optional(),
});
export type QualityInput = z.infer<typeof qualityInput>;
/** Utólag (a gépen) javítható MEO-mezők. */
export const qualityEdit = qualityInput
  .pick({
    sku: true,
    serial: true,
    product: true,
    qty: true,
    result: true,
    defect: true,
    note: true,
    team: true,
    people: true,
  })
  .partial();
export type QualityEdit = z.infer<typeof qualityEdit>;
/** Ezek módosítása a raktári könyvelést is érinti (ellenmozgás + új könyvelés). */
export const stockFields = ['sku', 'product', 'qty', 'result'] as const;
const editLabels: Record<keyof QualityEdit, string> = {
  sku: 'Cikkszám',
  serial: 'Egyedi azonosító',
  product: 'Termék',
  qty: 'Db',
  result: 'Minősítés',
  defect: 'Hiba',
  note: 'Leírás',
  team: 'Csapat',
  people: 'Kolléga',
};
/** A ténylegesen változó mezők (a változatlanok kimaradnak). */
export function editChanges(q: QualityCheck, patch: QualityEdit): QualityEdit {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch) as [keyof QualityEdit, unknown][]) {
    if (v === undefined) continue;
    const next = k === 'serial' ? normSerial(String(v)) : v;
    if (JSON.stringify(next) !== JSON.stringify(q[k] ?? (k === 'serial' ? '' : undefined))) out[k] = next;
  }
  return out as QualityEdit;
}
/** Utólagos javítás: a minősítés változásával a tétel a megfelelő gyűjtőbe kerül, nyitott állapotban. */
function applyEdit(q: QualityCheck, patch: QualityEdit, ev: (t: string) => FieldEvent[]): QualityCheck {
  const ch = editChanges(q, patch);
  const keys = Object.keys(ch) as (keyof QualityEdit)[];
  if (!keys.length) return q;
  const next: QualityCheck = { ...q, ...ch };
  if (next.result !== 'ok' && !next.defect && !next.note)
    throw Error('Javításra váró vagy rossz terméknél add meg a hibát.');
  if (!next.sku && !next.product) throw Error('A termék vagy a cikkszám nem lehet üres.');
  if (ch.result) {
    next.queue = qualityResults.find(r => r.key === ch.result)!.queue;
    next.status = 'open';
    next.repaired = false;
  }
  if (keys.some(k => (stockFields as readonly string[]).includes(k))) next.stockRev = (q.stockRev ?? 0) + 1;
  const show = (k: keyof QualityEdit, v: unknown) =>
    k === 'result' ? qualityResults.find(r => r.key === v)?.label : Array.isArray(v) ? v.join(', ') : String(v ?? '');
  const text = keys.map(k => `${editLabels[k]}: ${show(k, q[k]) || '—'} → ${show(k, ch[k]) || '—'}`).join('; ');
  return { ...next, events: ev('Módosítva – ' + text) };
}
export type MaintenanceInput = z.infer<typeof maintenanceInput>;

/**
 * Egyedi azonosító a címke szövegéből vagy QR-kódjából: betű(k) + szám, perjelekkel tagolva (pl. D12723/1//1).
 * Ha a szövegben nincs ilyen minta, null.
 */
export function serialFrom(text: string): string | null {
  const m = text.toUpperCase().match(/\b[A-Z]{1,3}\d{3,}(?:\/+\d+)+/);
  return m ? m[0] : null;
}
export const normSerial = (s: string) => s.trim().toUpperCase().replace(/\s+/g, '');
/** Új MEO-rekord a bemenetből: a minősítés dönti el, melyik gyűjtőbe kerül. */
export function newQualityCheck(input: QualityInput, by: string, at: string): QualityCheck {
  if (input.result !== 'ok' && !input.defect && !input.note)
    throw Error('Javításra váró vagy rossz terméknél add meg a hibát.');
  if (!input.sku && !input.product) throw Error('Olvasd be vagy írd be a termék cikkszámát.');
  const queue = qualityResults.find(r => r.key === input.result)!.queue;
  return {
    ...input,
    serial: normSerial(input.serial ?? ''),
    queue,
    status: 'open',
    messages: [],
    events: [{ at, by, text: 'Rögzítve: ' + qualityResults.find(r => r.key === input.result)!.label }],
  };
}
export function newMaintenanceTicket(input: MaintenanceInput, by: string, at: string, rank: number): MaintenanceTicket {
  return {
    ...input,
    priority: input.priority ?? 'normal',
    status: 'new',
    rank,
    assignee: input.assignee ?? '',
    doneNote: '',
    messages: [],
    events: [{ at, by, text: 'Bejelentve' }],
  };
}

// ---------------- Műveletek (oda-vissza kommunikáció, státusz, prioritás) ----------------
export const actionInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('message'), text: text(2000).min(1) }),
  z.object({ action: z.literal('progress') }),
  z.object({ action: z.literal('done'), note: text(2000).optional() }),
  z.object({ action: z.literal('reopen') }),
  z.object({ action: z.literal('reject'), note: text(2000).optional() }),
  z.object({ action: z.literal('priority'), priority: z.enum(['urgent', 'high', 'normal', 'low']) }),
  z.object({ action: z.literal('rank'), rank: z.number().int().min(0).max(1_000_000) }),
  z.object({ action: z.literal('assign'), assignee: text(120) }),
  z.object({ action: z.literal('schedule') }),
  z.object({ action: z.literal('photo'), photo }),
  z.object({ action: z.literal('due'), due: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]) }),
  z.object({ action: z.literal('edit'), patch: qualityEdit }),
]);
export type FieldAction = z.infer<typeof actionInput>;

/** Egy művelet alkalmazása a rekordra (tiszta függvény; a szerver ezt futtatja mentés előtt). */
export function applyAction<T extends QualityCheck | MaintenanceTicket>(
  kind: FieldKind,
  data: T,
  a: FieldAction,
  by: string,
  at: string,
): T {
  const ev = (t: string) => [...data.events, { at, by, text: t }].slice(-100);
  if (a.action === 'message')
    return { ...data, messages: [...data.messages, { at, by, text: a.text }].slice(-200) } as T;
  if (a.action === 'photo')
    return { ...data, photos: [...data.photos, a.photo].slice(-12), events: ev('Fotó hozzáadva') };
  if (a.action === 'due') {
    const rest = { ...data } as T & { due?: string };
    delete rest.due;
    return {
      ...rest,
      ...(a.due ? { due: a.due } : {}),
      events: ev(a.due ? 'Határidő: ' + a.due : 'Határidő törölve'),
    } as T;
  }
  if (kind === 'quality' && a.action === 'priority')
    return { ...data, priority: a.priority, events: ev('Prioritás: ' + priorityLabels[a.priority]) } as T;
  if (kind === 'quality') {
    const q = data as QualityCheck;
    if (a.action === 'edit') return applyEdit(q, a.patch, ev) as T;
    const act = queueActions[q.queue];
    if (a.action === 'progress' && act.progress) return { ...q, status: 'progress', events: ev(act.progress) } as T;
    if (a.action === 'done') {
      const note = a.note ? ' – ' + a.note : '';
      // a kijavított termék a raktári gyűjtőbe megy tovább
      if (q.queue === 'afterwork')
        return {
          ...q,
          queue: 'warehouse',
          status: 'open',
          repaired: true,
          events: ev(act.done + note + ' → raktári gyűjtő'),
        } as T;
      return { ...q, status: 'done', events: ev(act.done + note) } as T;
    }
    if (a.action === 'reopen') return { ...q, status: 'open', events: ev('Újranyitva') } as T;
    throw Error('Ez a művelet a MEO-tételnél nem használható.');
  }
  const m = data as MaintenanceTicket;
  switch (a.action) {
    case 'schedule':
      return { ...m, status: 'queued', events: ev('Ütemezve') } as T;
    case 'progress':
      return { ...m, status: 'progress', assignee: m.assignee || by, events: ev('Munka megkezdve') } as T;
    case 'done':
      return { ...m, status: 'done', doneNote: a.note ?? '', events: ev('Kész' + (a.note ? ': ' + a.note : '')) } as T;
    case 'reject':
      return {
        ...m,
        status: 'rejected',
        doneNote: a.note ?? '',
        events: ev('Elutasítva' + (a.note ? ': ' + a.note : '')),
      } as T;
    case 'reopen':
      return { ...m, status: 'new', events: ev('Újranyitva') } as T;
    case 'priority':
      return { ...m, priority: a.priority, events: ev('Prioritás: ' + priorityLabels[a.priority]) } as T;
    case 'rank':
      return { ...m, rank: a.rank } as T;
    case 'assign':
      return {
        ...m,
        assignee: a.assignee,
        events: ev(a.assignee ? 'Kiosztva: ' + a.assignee : 'Kiosztás törölve'),
      } as T;
  }
  throw Error('Ismeretlen művelet.');
}

/** Karbantartási sor: nyitottak elöl, prioritás, majd a vezető sorrendje, végül a bejelentés ideje. */
export function maintenanceOrder(a: FieldItem<MaintenanceTicket>, b: FieldItem<MaintenanceTicket>) {
  const open = (s: MaintenanceStatus) => (s === 'done' || s === 'rejected' ? 1 : 0);
  return (
    open(a.data.status) - open(b.data.status) ||
    priorityOrder.indexOf(a.data.priority) - priorityOrder.indexOf(b.data.priority) ||
    (a.data.due ?? '9999').localeCompare(b.data.due ?? '9999') ||
    a.data.rank - b.data.rank ||
    a.createdAt.localeCompare(b.createdAt)
  );
}

/** MEO-lista: nyitottak elöl, prioritás, határidő, majd a legújabb. */
export function qualityOrder(a: FieldItem<QualityCheck>, b: FieldItem<QualityCheck>) {
  const open = (i: FieldItem<QualityCheck>) => (i.data.status === 'done' ? 1 : 0);
  return (
    open(a) - open(b) ||
    priorityOrder.indexOf(a.data.priority ?? 'normal') - priorityOrder.indexOf(b.data.priority ?? 'normal') ||
    (a.data.due ?? '9999').localeCompare(b.data.due ?? '9999') ||
    b.createdAt.localeCompare(a.createdAt)
  );
}
/** MEO-statisztika egy időszakra: minősítés szerinti darab, hibaokok, csapatok, termékek. */
export function qualityStats(items: FieldItem<QualityCheck>[], from: string, to: string) {
  const rows = items.filter(i => i.createdAt.slice(0, 10) >= from && i.createdAt.slice(0, 10) <= to);
  const sum = (f: (i: FieldItem<QualityCheck>) => boolean) => rows.filter(f).reduce((n, i) => n + i.data.qty, 0);
  const total = sum(() => true);
  const group = (key: (i: FieldItem<QualityCheck>) => string, only: (i: FieldItem<QualityCheck>) => boolean) => {
    const m = new Map<string, number>();
    for (const i of rows.filter(only)) {
      const k = key(i) || '—';
      m.set(k, (m.get(k) ?? 0) + i.data.qty);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, qty]) => ({ name, qty }));
  };
  const bad = (i: FieldItem<QualityCheck>) => i.data.result !== 'ok';
  return {
    checks: rows.length,
    total,
    ok: sum(i => i.data.result === 'ok'),
    repair: sum(i => i.data.result === 'repair'),
    scrap: sum(i => i.data.result === 'scrap'),
    okRate: total ? (sum(i => i.data.result === 'ok') / total) * 100 : null,
    defects: group(i => i.data.defect, bad),
    teams: group(i => i.data.team || i.data.people.join(' + '), bad),
    products: group(i => i.data.product || i.data.sku, bad),
    open: {
      warehouse: rows.filter(i => i.data.queue === 'warehouse' && i.data.status !== 'done').length,
      afterwork: rows.filter(i => i.data.queue === 'afterwork' && i.data.status !== 'done').length,
      scrap: rows.filter(i => i.data.queue === 'scrap' && i.data.status !== 'done').length,
    },
  };
}
export function maintenanceStats(items: FieldItem<MaintenanceTicket>[], from: string, to: string) {
  const rows = items.filter(i => i.createdAt.slice(0, 10) >= from && i.createdAt.slice(0, 10) <= to);
  const doneAt = (i: FieldItem<MaintenanceTicket>) =>
    i.data.status === 'done' ? [...i.data.events].reverse().find(e => e.text.startsWith('Kész'))?.at : undefined;
  const hours = rows
    .map(i => {
      const d = doneAt(i);
      return d ? (Date.parse(d) - Date.parse(i.createdAt)) / 3600_000 : null;
    })
    .filter((h): h is number => h !== null)
    .sort((a, b) => a - b);
  const count = (k: (i: FieldItem<MaintenanceTicket>) => string) => {
    const m = new Map<string, number>();
    for (const i of rows) m.set(k(i) || '—', (m.get(k(i) || '—') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  };
  return {
    total: rows.length,
    open: rows.filter(i => i.data.status !== 'done' && i.data.status !== 'rejected').length,
    done: rows.filter(i => i.data.status === 'done').length,
    medianHours: hours.length ? hours[Math.floor(hours.length / 2)] : null,
    byCategory: count(i => maintenanceCategories.find(c => c.key === i.data.category)?.label ?? ''),
    byAsset: count(i => i.data.asset),
    byFault: count(i => i.data.faultType),
  };
}

export const normText = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
/** PDA-keresés: a beírt szavak mind szerepelnek (sorrendtől, ékezettől, kis/nagybetűtől, szóköztől, írásjeltől
 *  függetlenül), pl. „dn400x1500”, „dn 400 1500”, „tiszt akna” → „DN400X1500 160FF TISZT.AKNA”. */
export function searchMatch(haystack: string, query: string) {
  const words = normText(query).split(' ').filter(Boolean);
  if (!words.length) return false;
  const hay = normText(haystack),
    compact = hay.replace(/[^a-z0-9]/g, '');
  return words.every(w => hay.includes(w) || compact.includes(w.replace(/[^a-z0-9]/g, '') || w));
}
/** Vonalkód / cikkszám → termék: pontos egyezés, különben a 2-es gyártási és 3-as értékesítési cikkszám azonos utótagja. */
export function findProduct<P extends { sku: string; name: string }>(products: P[], code: string): P | null {
  const c = normText(code).replace(/\s/g, '');
  if (!c) return null;
  return (
    products.find(p => normText(p.sku).replace(/\s/g, '') === c) ??
    products.find(p => /^[23]\d{5,}$/.test(c) && /^[23]\d{5,}$/.test(p.sku) && p.sku.slice(1) === c.slice(1)) ??
    null
  );
}
