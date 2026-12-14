// Öntéstábla frissítése a termelésből: az aktuális hét minden olyan napján (a mai napig), amelyről van termelési
// adat, a tábla a ténylegesen öntött termékeket mutatja a tényleges karon. Öntésnek csak a „Szerszám szerelés” sorok
// számítanak, a kar a Gép költséghely mezőből jön.
//  - A fedél a saját termékével egy szerszámban öntődik: a terméke csempéjére kerül (azonos DN-méret, ugyanazon a
//    karon). Kivétel (saját szerszámhely): DN600 fedél lapos/átemelő/univerzális, DN700 fedél, Polytech, Optika Trade.
//  - Szerszámhely-szám = az egyszerre futó termékek száma. Ha egy termék szerelései véget értek, mielőtt egy másiké
//    elkezdődött (időpont a „Munka kezdete” mezőből), az szerszámcsere ugyanazon a helyen: kettéosztott csempe
//    (a: a régi, b: az új termék), nem nyílik új szerszámhely.
//  - A meglévő tervtétel újrahasznosul (gyártási lista-kapcsolat, szerszám, karoldal megmarad), a rossz karon lévő
//    átkerül; a tervben nem szereplő öntés új tervtétel; a nem öntött tervtétel törlődik (a mai napon nem).
//  - Az áthelyezett termék a hét további napjain folytatódó tervtételei is átkerülnek (ha a cél hely szabad).
import { arms, monday, weekDays, type Actual, type Plan, type State } from './model';
import { catalogItems } from './catalog';
import { minimumPlanRows, planRows, rowKey } from './planner-rows';
import { productKey, isCastingRecord } from './plan-align';

const castingArm = (arm: string) => arms.some(a => a.id === arm);
/** Fedél-e (és ha igen, a saját termékével öntődik-e). */
export function lidKind(name: string): 'none' | 'with-body' | 'own' {
  const k = productKey(name);
  if (!k.includes('fedel')) return 'none';
  return /dn600fedel(lapos|atemelo|univerzalis)|dn700.*fedel|polytech|optikatrade|optika/.test(k) ? 'own' : 'with-body';
}
const sizeOf = (name: string) => productKey(name).match(/dn(\d{3,4})/)?.[1] ?? '';

export type SyncSummary = {
  state: State;
  days: string[];
  kept: number;
  moved: { product: string; date: string; from: string; to: string }[];
  added: { product: string; date: string; arm: string; qty: number }[];
  removed: { product: string; date: string; arm: string }[];
  carried: { product: string; date: string; from: string; to: string }[];
  /** szerszámcserék napközben (kettéosztott csempe) */
  changes: { date: string; arm: string; from: string; to: string }[];
  /** fedelek a termékük csempéjén */
  lids: { date: string; arm: string; lid: string; body: string }[];
};
type Cast = {
  key: string;
  name: string;
  qty: number;
  start: string;
  end: string;
  lids: { product: string; qty: number }[];
};

/** Egy kar egy napjának öntései szerszámhelyekre bontva (fedelek a termékükön, cserék egy helyen). */
export function armDaySlots(
  records: Actual[],
  kindOf: (name: string) => ReturnType<typeof lidKind> = lidKind,
): { slots: Cast[][]; lids: { lid: string; body: string }[] } {
  const byKey = new Map<string, Cast>();
  for (const r of records) {
    const key = productKey(r.product);
    const c = byKey.get(key) ?? { key, name: r.product, qty: 0, start: '', end: '', lids: [] };
    c.qty += r.qty;
    if (r.start && (!c.start || r.start < c.start)) c.start = r.start;
    const e = r.end ?? r.start;
    if (e && (!c.end || e > c.end)) c.end = e;
    byKey.set(key, c);
  }
  const all = [...byKey.values()];
  const lids: { lid: string; body: string }[] = [];
  const bodies = all.filter(c => kindOf(c.name) !== 'with-body');
  const casts: Cast[] = [...bodies];
  for (const lid of all.filter(c => kindOf(c.name) === 'with-body')) {
    const size = sizeOf(lid.name);
    const overlap = (b: Cast) =>
      lid.start && b.start
        ? Math.max(0, Math.min(+toMin(lid.end), +toMin(b.end)) - Math.max(+toMin(lid.start), +toMin(b.start)))
        : 0;
    const body = bodies
      .filter(b => kindOf(b.name) === 'none' && size && sizeOf(b.name) === size)
      .sort((a, b) => overlap(b) - overlap(a) || b.qty - a.qty)[0];
    if (body) {
      body.lids.push({ product: lid.name, qty: lid.qty });
      lids.push({ lid: lid.name, body: body.name });
    } else casts.push(lid);
  }
  // időrend: a szerelések kezdete szerint; időpont nélkül külön hely
  casts.sort((a, b) => (a.start || '99:99').localeCompare(b.start || '99:99') || a.name.localeCompare(b.name, 'hu'));
  const slots: Cast[][] = [];
  for (const c of casts) {
    // csere: a régi termék utolsó szerelése után legalább 30 perccel kezdődik az új (a csere ideje)
    const free = c.start
      ? slots.find(s => s.length === 1 && s[0].end && s[0].start && toMin(c.start) - toMin(s[0].end) >= 30)
      : undefined;
    if (free) free.push(c);
    else slots.push([c]);
  }
  return { slots, lids };
}
const toMin = (t: string) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : 0);
const daysBefore = (d: string, n: number) =>
  new Date(Date.parse(d + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);

/**
 * Egy kar állapota a megadott nap előtti utolsó tervezett/öntött napon (legfeljebb 14 napra visszamenőleg):
 * szerszámhely → az ott utoljára futó termék (kettéosztott csempénél a csere utáni, „b” fél).
 */

/** Mint a `lastOnArm`, de szerszámhelyenként minden aznapi tétel (egymásra szerelt / kettéosztott csempénél kettő). */
export function lastOnArmAll(plans: Plan[], arm: string, date: string): Map<number, Plan[]> {
  const from = daysBefore(date, 14);
  const last = plans.reduce(
    (m, p) => (p.arm === arm && p.date < date && p.date >= from && p.date > m ? p.date : m),
    '',
  );
  const out = new Map<number, Plan[]>();
  if (!last) return out;
  const { positions } = planRows(plans, weekDays(monday(last)), arm);
  for (const p of plans
    .filter(p => p.arm === arm && p.date === last)
    .sort((a, b) => (a.half ?? '').localeCompare(b.half ?? ''))) {
    const r = positions.get(p.id) ?? p.row ?? 0;
    out.set(r, [...(out.get(r) ?? []), p]);
  }
  return out;
}

export function syncPlansWithProduction(
  state: State,
  today: string,
  actuals: Actual[],
  /** onlyDate: csak ez az egy nap frissül (a hét többi napja és a folytatás érintetlen marad) */
  opts: { at?: string; newId?: () => string; onlyDate?: string; week?: string } = {},
): SyncSummary {
  // week: a frissítendő hét (alapból a mai napé; import után az importált nap hete is lehet)
  const week = opts.week ?? monday(today),
    days = weekDays(week);
  const at = opts.at ?? new Date().toISOString(),
    newId = opts.newId ?? (() => crypto.randomUUID());
  // nap → kar → öntési sorok
  const ran = new Map<string, Map<string, Actual[]>>();
  for (const r of actuals) {
    if (!isCastingRecord(r) || !days.includes(r.date) || r.date > today || r.qty <= 0) continue;
    if (opts.onlyDate && r.date !== opts.onlyDate) continue;
    const d = ran.get(r.date) ?? new Map<string, Actual[]>();
    d.set(r.arm, [...(d.get(r.arm) ?? []), r]);
    ran.set(r.date, d);
  }
  const syncDays = [...ran.keys()].sort();
  // kar → nap → az aznap öntött termékkulcsok (az előző heti állapothoz, ha nincs tervtétel)
  const castDays = new Map<string, Map<string, Set<string>>>();
  for (const r of actuals) {
    if (!isCastingRecord(r) || r.qty <= 0) continue;
    const byDay = castDays.get(r.arm) ?? new Map<string, Set<string>>();
    byDay.set(r.date, (byDay.get(r.date) ?? new Set<string>()).add(productKey(r.product)));
    castDays.set(r.arm, byDay);
  }
  const castBefore = (arm: string, date: string) => {
    const from = daysBefore(date, 14),
      byDay = castDays.get(arm);
    const last = [...(byDay?.keys() ?? [])]
      .filter(d => d < date && d >= from)
      .sort()
      .at(-1);
    return last ? byDay!.get(last)! : new Set<string>();
  };
  const summary: SyncSummary = {
    state,
    days: syncDays,
    kept: 0,
    moved: [],
    added: [],
    removed: [],
    carried: [],
    changes: [],
    lids: [],
  };
  if (!syncDays.length) return summary;
  const products = catalogItems(state.catalog, state.products).filter(p => p.kind === 'product');
  const productByKey = new Map(products.map(p => [productKey(p.name), p]));
  // a Termékek oldalon megadott fedélbeállítás felülírja a név szerinti szabályt
  const kindOf = (name: string) => {
    const k = lidKind(name);
    return k === 'none' ? k : (productByKey.get(productKey(name))?.lid ?? k);
  };
  const demandByKey = new Map((state.orderData?.active?.rows ?? []).map(r => [productKey(r.name), r]));
  const plannerRows = { ...state.plannerRows };
  const layouts = new Map(
    arms.map(a => [a.id, planRows(state.plans, days, a.id, plannerRows[rowKey(week, a.id)] ?? 1)]),
  );
  let plans = state.plans.map(p =>
    monday(p.date) === week && castingArm(p.arm)
      ? { ...p, row: layouts.get(p.arm)?.positions.get(p.id) ?? p.row ?? 0 }
      : p,
  );
  const note = (date: string) => `Termelés szerint frissítve (${date})`;
  const lastMove = new Map<
    string,
    { key: string; fromArm: string; fromRow: number; toArm: string; toRow: number; date: string }
  >();
  for (const date of syncDays) {
    const day = ran.get(date)!;
    const existing = plans.filter(p => p.date === date && castingArm(p.arm));
    const used = new Set<string>();
    type Target = { arm: string; slot: number; half?: 'a' | 'b'; stacked?: boolean; cast: Cast; plan?: Plan };
    const targets: Target[] = [];
    for (const [arm, records] of day) {
      const { slots, lids } = armDaySlots(records, kindOf);
      for (const l of lids) summary.lids.push({ date, arm, ...l });
      slots.forEach((slot, i) => {
        if (slot.length === 2) summary.changes.push({ date, arm, from: slot[0].name, to: slot[1].name });
        slot.forEach((cast, j) =>
          targets.push({ arm, slot: i, half: slot.length === 2 ? (j ? 'b' : 'a') : undefined, cast }),
        );
      });
    }
    // meglévő tervtételek párosítása: előbb ugyanazon a karon, aztán bárhol aznap
    for (const pass of [true, false])
      for (const t of targets) {
        if (t.plan) continue;
        const hit = existing.find(
          p => !used.has(p.id) && productKey(p.product) === t.cast.key && (!pass || p.arm === t.arm),
        );
        if (hit) {
          t.plan = hit;
          used.add(hit.id);
        }
      }
    // az előző öntési nap állapota karonként: szerszámhely → az ott futó tételek
    const before = new Map<string, Map<number, Plan[]>>();
    for (const arm of day.keys()) before.set(arm, lastOnArmAll(plans, arm, date));
    // egymásra szerelt szerszámok: ha két, egész nap együtt futó termék előző nap vagy a mai tervben egy szerszámhelyen,
    // egymásra szerelve volt, ma is egy hely két fele marad (nem két külön szerszámhely, és nem szerszámcsere)
    for (const arm of day.keys()) {
      const pairs: [string, string][] = [];
      for (const ps of before.get(arm)!.values()) {
        const s = ps.filter(p => p.stacked);
        if (s.length === 2) pairs.push([productKey(s[0].product), productKey(s[1].product)]);
      }
      for (const p of existing.filter(x => x.arm === arm && x.stacked && x.half === 'a')) {
        const q = existing.find(x => x.arm === arm && x.stacked && x.half === 'b' && (x.row ?? 0) === (p.row ?? 0));
        if (q) pairs.push([productKey(p.product), productKey(q.product)]);
      }
      for (const [ka, kb] of pairs) {
        const ta = targets.find(t => t.arm === arm && !t.half && t.cast.key === ka),
          tb = targets.find(t => t.arm === arm && !t.half && t.cast.key === kb);
        if (!ta || !tb || ta === tb) continue;
        tb.slot = ta.slot;
        ta.half = 'a';
        tb.half = 'b';
        ta.stacked = tb.stacked = true;
      }
    }
    // a mai napon a nem öntött tervtételek maradnak: az ő helyük foglalt
    const keptToday = date >= today ? existing.filter(p => !used.has(p.id)) : [];
    // szerszámhely (sor) karonként és helyenként: lehetőleg a párosított tervtétel régi sora
    const rowOf = new Map<string, number>();
    const taken = new Map<string, Set<number>>();
    const take = (arm: string, row: number) => {
      const s = taken.get(arm) ?? new Set<number>();
      s.add(row);
      taken.set(arm, s);
    };
    for (const p of keptToday) take(p.arm, p.row ?? 0);
    const slotKeys = [...new Set(targets.map(t => t.arm + '|' + t.slot))];
    const assign = (sk: string, row: number) => {
      const [arm] = sk.split('|');
      take(arm, row);
      rowOf.set(sk, row);
      const count = Math.max(layouts.get(arm)?.count ?? 1, plannerRows[rowKey(week, arm)] ?? 1);
      if (row + 1 > count) plannerRows[rowKey(week, arm)] = row + 1;
    };
    // 1. a szerszám a helyén marad: a nap első terméke ott, ahol előző nap is futott
    for (const sk of slotKeys) {
      const [arm] = sk.split('|');
      const first = targets.find(t => t.arm + '|' + t.slot === sk && t.half !== 'b')!;
      const row = [...(before.get(arm) ?? new Map<number, Plan[]>())].find(
        ([r, ps]) => ps.some(p => productKey(p.product) === first.cast.key) && !taken.get(arm)?.has(r),
      )?.[0];
      if (row !== undefined) assign(sk, row);
    }
    // 2. a többi: lehetőleg a párosított tervtétel régi sora, különben az első szabad hely
    for (const sk of slotKeys) {
      if (rowOf.has(sk)) continue;
      const [arm] = sk.split('|');
      const pref = targets
        .filter(t => t.arm + '|' + t.slot === sk && t.plan && t.plan.arm === arm)
        .map(t => t.plan!.row ?? 0)
        .find(r => !taken.get(arm)?.has(r));
      let row = pref ?? 0;
      if (pref === undefined) while (taken.get(arm)?.has(row)) row++;
      assign(sk, row);
    }
    /**
     * Szerszámcsere: a fél csempe második terméke, vagy más termék, mint előző nap ugyanazon a helyen.
     * Ha a karnak nincs előző tervtétele (pl. hétfő, üres előző hét), a termelési adat dönt: az előző öntési
     * napon ugyanezen a karon öntötték-e.
     */
    const isChange = (t: Target, row: number) => {
      if (t.half === 'b' && !t.stacked) return true;
      const prev = before.get(t.arm);
      if (prev?.size) return !(prev.get(row) ?? []).some(p => productKey(p.product) === t.cast.key);
      return !castBefore(t.arm, date).has(t.cast.key);
    };
    const changed = new Map<string, Plan>();
    for (const t of targets) {
      const row = rowOf.get(t.arm + '|' + t.slot)!;
      const lids = t.cast.lids.length ? t.cast.lids : undefined;
      if (t.plan) {
        const p = t.plan;
        const moved = p.arm !== t.arm;
        if (moved) {
          summary.moved.push({ product: p.product, date, from: p.arm, to: t.arm });
          lastMove.set(t.cast.key, {
            key: t.cast.key,
            fromArm: p.arm,
            fromRow: p.row ?? 0,
            toArm: t.arm,
            toRow: row,
            date,
          });
        } else summary.kept++;
        const change = isChange(t, row);
        changed.set(p.id, {
          ...p,
          arm: t.arm,
          row,
          half: t.half,
          stacked: t.stacked || undefined,
          qty: t.cast.qty,
          lids,
          change,
          ...(moved || p.row !== row || p.half !== t.half || p.qty !== t.cast.qty || p.change !== change
            ? { note: note(date), updatedAt: at }
            : {}),
        });
        continue;
      }
      const product = productByKey.get(t.cast.key),
        demand = demandByKey.get(t.cast.key);
      const change = isChange(t, row),
        prev = change
          ? undefined
          : before
              .get(t.arm)
              ?.get(row)
              ?.find(p => productKey(p.product) === t.cast.key);
      const id = newId();
      changed.set(id, {
        id,
        row,
        date,
        arm: t.arm,
        half: t.half,
        stacked: t.stacked || undefined,
        side: prev ? prev.side : '1. oldal',
        product: product?.name ?? demand?.name ?? t.cast.name,
        ...(product ? { productId: product.id, ...(product.sku ? { sku: product.sku } : {}) } : {}),
        mold: prev ? prev.mold : '',
        qty: t.cast.qty,
        lids,
        change,
        note: note(date),
        prep: 'Előkészítve',
        done: false,
        ...(demand ? { demandKey: demand.key, demandSkus: demand.skus, demandDetached: false } : {}),
        updatedAt: at,
      });
      summary.added.push({ product: product?.name ?? t.cast.name, date, arm: t.arm, qty: t.cast.qty });
    }
    // a nem öntött tervtételek törlése (a mai napon nem)
    const drop = new Set(date < today ? existing.filter(p => !used.has(p.id)).map(p => p.id) : []);
    for (const p of existing) if (drop.has(p.id)) summary.removed.push({ product: p.product, date, arm: p.arm });
    plans = [...plans.filter(p => !drop.has(p.id) && !changed.has(p.id)), ...changed.values()];
  }
  // az áthelyezett termékek további napjai a hét végéig (folytatás ugyanazon a régi helyen)
  for (const m of opts.onlyDate ? [] : lastMove.values()) {
    for (const d of days.filter(d => d > m.date)) {
      if (ran.has(d)) break; // azt a napot a termelés már rendezte
      const next = plans.find(p => p.date === d && p.arm === m.fromArm && (p.row ?? 0) === m.fromRow);
      if (!next || productKey(next.product) !== m.key) break;
      if (plans.some(p => p.date === d && p.arm === m.toArm && (p.row ?? 0) === m.toRow)) break;
      plans = plans.map(p =>
        p.id === next.id ? { ...p, arm: m.toArm, row: m.toRow, change: false, note: note(m.date), updatedAt: at } : p,
      );
      summary.carried.push({ product: next.product, date: d, from: m.fromArm, to: m.toArm });
    }
  }
  // a hét üresen maradt szerszámhelyei megszűnnek (a karonkénti minimum alá nem)
  for (const a of arms) {
    const key = rowKey(week, a.id);
    if (plannerRows[key] === undefined) continue;
    const used = plans.filter(p => p.arm === a.id && days.includes(p.date)).map(p => (p.row ?? 0) + 1);
    plannerRows[key] = Math.max(minimumPlanRows(a.id), ...used);
  }
  summary.state = { ...state, plans, plannerRows };
  return summary;
}
