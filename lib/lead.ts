// Műszakvezetés (PDA + gép): műszakátadás-ellenőrzés területenként, jelenlét a műszakbeosztásból,
// öntéstervi visszajelzés (kar kiesett, szerszám áthelyezve) és munkalapkérés. Külön táblában (lib/lead-store.ts).
import { z } from 'zod';
import { calendarDay } from './work-calendar';
import { dateAdd } from './model';

export const leadAreas = [
  { key: 'Ferry', label: 'Ferry', tone: 'blue' },
  { key: 'Orex', label: 'Orex', tone: 'green' },
  { key: 'RisingSun', label: 'RisingSun', tone: 'red' },
  { key: 'Utómunka', label: 'Utómunka', tone: 'yellow' },
] as const;
export type LeadArea = (typeof leadAreas)[number]['key'];
export const leadShifts = ['Délelőtt', 'Délután'] as const;
export type LeadShift = (typeof leadShifts)[number];
export type LeadKind = 'handover' | 'attendance' | 'change' | 'worksheet' | 'leave' | 'recipe' | 'sick';

/** Műszakátadás ellenőrzőlista területenként. */
// a rend/tisztaság és a hulladék/sorja egy pont; a munkavédelem külön pontokban
const common = [
  'Rend, tisztaság; hulladék és sorja összegyűjtve',
  'Kéziszerszámok visszapakolva a helyükre',
  'Közlekedési utak, vészkijáratok szabadok',
  'Egyéni védőeszközök megvannak, épek (kesztyű, védőszemüveg, hallásvédő, cipő)',
  'Tűzoltó készülék, elsősegélydoboz hozzáférhető',
  'Elektromos kábelek, hosszabbítók épek, nincs csöpögés, kiömlés',
];
const machine = [
  'Gép és karok hibamentesek (hiba bejelentve)',
  'Védőburkolatok, vészleállítók, kerítés ajtók rendben',
  'Gázellátás, égők rendben, nincs gázszag',
  'Alapanyag a helyén, zsákok lezárva',
];
export const handoverItems: Record<LeadArea, string[]> = {
  Ferry: [...common, ...machine],
  Orex: [...common, ...machine],
  RisingSun: [...common, ...machine],
  Utómunka: [...common, 'Kések, fúrók, hegesztők kikapcsolva, a helyükön', 'Késztermékek jelölve, a helyükön'],
};
export type CheckMark = 'ok' | 'bad';
/** giver: átadó kollégák (a műszak), taker: átvevők (a következő műszak); a beosztásból előtöltve. */
export type Handover = { checks: Record<string, CheckMark>; note: string; done: boolean; giver?: string[]; taker?: string[] };
export type AttendanceStatus = 'ontime' | 'late' | 'absent' | 'sick';
export const attendanceLabels: Record<AttendanceStatus, string> = {
  ontime: 'Időben',
  late: 'Késett',
  absent: 'Nem jött be',
  sick: 'Betegszabadság',
};
export type Attendance = {
  status: AttendanceStatus | null;
  lateMin: number;
  starter: boolean;
  ppe: CheckMark | null;
  note: string;
};
export type ChangeType = 'arm-down' | 'mold-moved' | 'other';
export const changeLabels: Record<ChangeType, string> = {
  'arm-down': 'Kar kiesett',
  'mold-moved': 'Szerszám máshova került',
  other: 'Egyéb eltérés',
};
export type PlanChange = { type: ChangeType; arm: string; toArm: string; product: string; note: string };
/** Szabadságkérelem: date = első nap, ref = kolléga, to = utolsó nap (munkanapok vonódnak le a keretből). */
export type LeaveApproval = 'pending' | 'approved' | 'rejected';
export const approvalLabels: Record<LeaveApproval, string> = { pending: 'Jóváhagyásra vár', approved: 'Jóváhagyva', rejected: 'Elutasítva' };
/** approval: a PDA-ról érkező kérelem „pending”; a gépen hagyható jóvá (a korábbi, jelölés nélküli kérelmek jóváhagyottak). */
export type Leave = { to: string; note: string; days: number; approval?: LeaveApproval; decidedBy?: string; decidedAt?: string };
export const approvalOf = (l: Pick<Leave, 'approval'>): LeaveApproval => l.approval ?? 'approved';
export type Worksheet = { arm: string; product: string; sku: string; qty: number | null; note: string };
export type LeadRecord<T = unknown> = {
  id: string;
  kind: LeadKind;
  date: string;
  shift: string;
  area: string;
  ref: string; // jelenlétnél a kolléga neve
  by: string;
  createdAt: string;
  updatedAt: string;
  /** visszajelzés/munkalap: open = új, done = a gépen átvezetve / kiadva */
  status: 'open' | 'done';
  reply: string;
  data: T;
};

const s = (n: number) => z.string().trim().max(n);
const base = {
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shift: z.enum(leadShifts),
  area: z.enum(leadAreas.map(a => a.key) as [LeadArea, ...LeadArea[]]),
};
const mark = z.enum(['ok', 'bad']);
export const leadInput = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('handover'),
    ...base,
    data: z.object({
      checks: z.record(s(120), mark),
      note: s(1000),
      done: z.boolean(),
      giver: z.array(s(80).min(1)).max(60).optional(),
      taker: z.array(s(80).min(1)).max(60).optional(),
    }),
  }),
  z.object({
    kind: z.literal('attendance'),
    ...base,
    ref: s(80).min(1),
    data: z.object({
      status: z.enum(['ontime', 'late', 'absent', 'sick']).nullable(),
      lateMin: z.number().int().min(0).max(720),
      starter: z.boolean(),
      ppe: mark.nullable(),
      note: s(1000),
    }),
  }),
  z.object({
    kind: z.literal('change'),
    ...base,
    data: z.object({
      type: z.enum(['arm-down', 'mold-moved', 'other']),
      arm: s(40).min(1),
      toArm: s(40),
      product: s(160),
      note: s(1000),
    }),
  }),
  z.object({
    kind: z.literal('worksheet'),
    ...base,
    data: z.object({
      arm: s(40),
      product: s(160).min(1),
      sku: s(60),
      qty: z.number().int().min(1).max(100000).nullable(),
      note: s(1000),
    }),
  }),
  z.object({
    kind: z.literal('leave'),
    date: base.date,
    shift: z.literal('').default(''),
    area: z.literal('').default(''),
    ref: s(80).min(1),
    data: z.object({ to: base.date, note: s(1000) }),
  }),
  // betegállomány egy napra (a gépi szabadság- és betegnaptárból); ref = kolléga
  z.object({
    kind: z.literal('sick'),
    date: base.date,
    shift: z.literal('').default(''),
    area: z.literal('').default(''),
    ref: s(80).min(1),
    data: z.object({ note: s(300).default('') }),
  }),
]);
export type LeadInput = z.infer<typeof leadInput>;
/** Egy napra/műszakra/területre/kollégára egy rekord (átadás, jelenlét); a többi mindig új sor. */
export const upsertKinds: LeadKind[] = ['handover', 'attendance', 'recipe', 'sick'];

/** A beosztásból melyik műszakvezetői fülre esik egy terület (a raktár, karbantartás az Utómunka fül alatt). */
export const leadAreaOf = (area: string): LeadArea | null =>
  area === 'Ferry' || area === 'Orex' || area === 'RisingSun'
    ? area
    : area === 'Utómunka' || area === 'Raktár' || area === 'Karbantartás'
      ? 'Utómunka'
      : null;

/** Időszaki összesítő a gép statisztikájához (jelenlét: kollégánként egy nap/műszak egyszer). */
export function leadSummary(records: LeadRecord[]) {
  const att = records.filter(r => r.kind === 'attendance') as LeadRecord<Attendance>[];
  const hand = records.filter(r => r.kind === 'handover') as LeadRecord<Handover>[];
  const by = (st: AttendanceStatus) => att.filter(r => r.data.status === st);
  return {
    checked: att.filter(r => r.data.status).length,
    late: by('late').length,
    lateMin: by('late').reduce((n, r) => n + r.data.lateMin, 0),
    absent: by('absent').length,
    sick: by('sick').length,
    ppeMissing: att.filter(r => r.data.ppe === 'bad').length,
    starters: att.filter(r => r.data.starter).length,
    handovers: hand.filter(r => r.data.done).length,
    handoverIssues: hand.reduce((n, r) => n + Object.values(r.data.checks).filter(v => v === 'bad').length, 0),
    openChanges: records.filter(r => r.kind === 'change' && r.status === 'open').length,
    openWorksheets: records.filter(r => r.kind === 'worksheet' && r.status === 'open').length,
    /** kollégánként: késés (db, perc), hiányzás, beteg, védőeszköz hiány */
    people: [...new Set(att.map(r => r.ref))]
      .map(name => {
        const mine = att.filter(r => r.ref === name);
        return {
          name,
          late: mine.filter(r => r.data.status === 'late').length,
          lateMin: mine.filter(r => r.data.status === 'late').reduce((n, r) => n + r.data.lateMin, 0),
          absent: mine.filter(r => r.data.status === 'absent').length,
          sick: mine.filter(r => r.data.status === 'sick').length,
          ppeMissing: mine.filter(r => r.data.ppe === 'bad').length,
          starter: mine.filter(r => r.data.starter).length,
        };
      })
      .filter(p => p.late || p.absent || p.sick || p.ppeMissing || p.starter)
      .sort((a, b) => b.late + b.absent + b.ppeMissing - (a.late + a.absent + a.ppeMissing) || a.name.localeCompare(b.name, 'hu')),
  };
}

/** Aktuális műszak Budapest-idő szerint (14:00-tól délután). */
export function currentShift(now = new Date()): LeadShift {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Budapest', hour: '2-digit', hourCycle: 'h23' }).format(now));
  return h >= 14 ? 'Délután' : 'Délelőtt';
}

// ---------------- Szabadság ----------------
/** Munkanap-e (hétköznap, nem ünnep/áthelyezett pihenőnap; vagy áthelyezett munkanap). */
export function isWorkday(date: string) {
  const t = calendarDay(date).type,
    wd = new Date(date + 'T12:00:00Z').getUTCDay();
  return t === 'working-saturday' || (t === 'normal' && wd >= 1 && wd <= 5);
}
/** A szabadság munkanapjai (legfeljebb 366 nap). */
export function leadDates(from: string, to: string) {
  const out: string[] = [];
  for (let d = from, i = 0; d <= to && i < 366; d = dateAdd(d, 1), i++) if (isWorkday(d)) out.push(d);
  return out;
}
/**
 * Éves szabadságkeret: felhasznált = a beosztásban „Szabadság” napok és a kérelmek munkanapjainak uniója az évben
 * (ugyanaz a nap egyszer számít, akár a beosztásban, akár kérelemben szerepel).
 */
export function leaveBalance(
  name: string,
  year: string,
  allowance: number | null,
  shifts: { date: string; name: string; status: string }[],
  leaves: Pick<LeadRecord<Pick<Leave, 'to' | 'approval'>>, 'date' | 'ref' | 'data'>[],
  today: string,
) {
  const days = new Set<string>();
  for (const s of shifts) if (s.name === name && s.status === 'Szabadság' && s.date.startsWith(year)) days.add(s.date);
  const pendingDays = new Set<string>();
  for (const l of leaves) {
    if (l.ref !== name) continue;
    const a = approvalOf(l.data);
    if (a !== 'rejected')
      for (const d of leadDates(l.date, l.data.to)) if (d.startsWith(year)) (a === 'approved' ? days : pendingDays).add(d);
  }
  const used = [...days].filter(d => d <= today).length,
    planned = days.size - used,
    pending = [...pendingDays].filter(d => !days.has(d)).length;
  return { allowance, used, planned, pending, left: allowance === null ? null : allowance - days.size };
}
/** Valódi név (legalább két, nagybetűvel kezdődő szó); a beosztás helyőrzői (NEM INDUL, Keresünk…) kimaradnak. */
export const isPersonName = (n: string) => /^\p{Lu}\p{Ll}+(?:[\s-]+\p{Lu}\p{Ll}*\.?)+$/u.test(n.trim());
/** Minden aktív kolléga (és akinek keret van) egyenlege az évre. */
export function leadBalances(
  names: string[],
  year: string,
  allowances: Record<string, number>,
  shifts: { date: string; name: string; status: string }[],
  leaves: Pick<LeadRecord<Pick<Leave, 'to' | 'approval'>>, 'date' | 'ref' | 'data'>[],
  today: string,
) {
  return [...new Set([...names.filter(isPersonName), ...Object.keys(allowances)])]
    .sort((a, b) => a.localeCompare(b, 'hu'))
    .map(name => ({ name, ...leaveBalance(name, year, allowances[name] ?? null, shifts, leaves, today) }));
}

// ---------------- MEO · receptúra-ellenőrzés ----------------
/**
 * Reggeli körbejárás: minden gép minden karján a beállított receptúra ellenőrzése az öntéstervben szereplő termékhez.
 * Rekord: kind 'recipe', date, area = gép, ref = kar (napi egy rekord karonként, felülírható).
 */
export type RecipeCheck = {
  product: string;
  result: 'ok' | 'deviation';
  t1: number | null; // 1. idő (perc)
  t2: number | null; // 2. idő (perc)
  rotSmall: number | null; // kis forgás
  rotLarge: number | null; // nagy forgás
  note: string;
};
const num = z.number().min(0).max(100000).nullable();
export const recipeInput = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    machine: z.enum(['Ferry', 'Orex', 'RisingSun']),
    arm: z.string().trim().min(1).max(40),
    data: z.object({
      product: z.string().trim().max(160),
      result: z.enum(['ok', 'deviation']),
      t1: num,
      t2: num,
      rotSmall: num,
      rotLarge: num,
      note: z.string().trim().max(1000),
    }),
  })
  .refine(r => r.data.result === 'ok' || r.data.note || [r.data.t1, r.data.t2, r.data.rotSmall, r.data.rotLarge].some(v => v !== null), {
    message: 'Eltérésnél add meg a beállított értékeket vagy írd le az eltérést.',
    path: ['data', 'note'],
  });
/** Napi állapot: tervezett karok, ellenőrzött, eltérés, hiányzó (a tervben szereplő, de nem ellenőrzött karok). */
export function recipeStatus(plannedArms: string[], checks: Pick<LeadRecord<RecipeCheck>, 'ref' | 'data'>[]) {
  const done = new Set(checks.map(c => c.ref));
  return {
    planned: plannedArms.length,
    checked: checks.length,
    deviations: checks.filter(c => c.data.result === 'deviation').length,
    missing: plannedArms.filter(a => !done.has(a)),
  };
}

// ---------------- Műszakvezetői teljesítés ----------------
export type DutyPerson = { date: string; shift: string; tab: LeadArea; name: string; status: string };
export type DutySlot = { tab: LeadArea; handover: boolean; checked: number; people: number };
export type DutyRow = { date: string; shift: LeadShift; state: 'ok' | 'missing' | 'running'; slots: DutySlot[]; by: string[] };
/** Akit a műszakvezetőnek a jelenlétben rögzítenie kell (szabadságon, betegen lévő nem). */
const onDuty = (status: string) => status === 'Beosztva' || status === 'Próbanap';
/**
 * Napi teljesítés műszakonként: ahol a beosztásban dolgozott valaki, ott a területre kell lezárt műszakátadás,
 * és minden beosztott kolléga jelenlétét rögzíteni kell. A még tartó (mai, aktuális vagy későbbi) műszak „running”.
 */
export function leadCompliance(
  roster: DutyPerson[],
  records: LeadRecord[],
  today: string,
  shiftNow: LeadShift = currentShift(),
  since = '',
) {
  const out: DutyRow[] = [];
  const dates = [...new Set(roster.map(p => p.date))].filter(d => d <= today && d >= since).sort().reverse();
  for (const date of dates)
    for (const shift of leadShifts) {
      const team = roster.filter(p => p.date === date && p.shift === shift && onDuty(p.status) && isPersonName(p.name));
      if (!team.length) continue;
      const recs = records.filter(r => r.date === date && r.shift === shift);
      const slots = leadAreas
        .map(a => a.key)
        .filter(tab => team.some(p => p.tab === tab))
        .map(tab => {
          const names = [...new Set(team.filter(p => p.tab === tab).map(p => p.name))];
          const att = recs.filter(r => r.kind === 'attendance' && r.area === tab && (r.data as Attendance).status);
          return {
            tab,
            handover: recs.some(r => r.kind === 'handover' && r.area === tab && (r.data as Handover).done),
            checked: names.filter(n => att.some(r => r.ref === n)).length,
            people: names.length,
          };
        });
      const ok = slots.every(s => s.handover && s.checked === s.people);
      const running = date === today && (shift === shiftNow || (shiftNow === 'Délelőtt' && shift === 'Délután'));
      out.push({
        date,
        shift,
        state: ok ? 'ok' : running ? 'running' : 'missing',
        slots,
        by: [...new Set(recs.filter(r => r.kind === 'handover' || r.kind === 'attendance').map(r => r.by))],
      });
    }
  return out;
}

// ---------------- Szabadság- és betegnaptár (gép) ----------------
/**
 * Egy nap kivétele egy szabadságszakaszból: a munkanapok közül a nap előtti és utáni rész marad (0, 1 vagy 2 szakasz).
 */
export function splitLeave(from: string, to: string, day: string): { from: string; to: string }[] {
  const days = leadDates(from, to).filter(d => d !== day);
  const before = days.filter(d => d < day),
    after = days.filter(d => d > day);
  return [before, after].filter(x => x.length).map(x => ({ from: x[0], to: x.at(-1)! }));
}
/** Szomszédos szakasz: a nap előtti/utáni munkanapon végződik/kezdődik (ide bővíthető az új nap). */
export function adjacentLeave<T extends { date: string; data: { to: string } }>(leaves: T[], day: string) {
  const prev = (d: string) => {
    let x = dateAdd(d, -1);
    for (let i = 0; i < 14 && !isWorkday(x); i++) x = dateAdd(x, -1);
    return x;
  };
  const next = (d: string) => {
    let x = dateAdd(d, 1);
    for (let i = 0; i < 14 && !isWorkday(x); i++) x = dateAdd(x, 1);
    return x;
  };
  return {
    before: leaves.find(l => l.data.to === prev(day) && l.date.slice(0, 4) === day.slice(0, 4)),
    after: leaves.find(l => l.date === next(day) && l.data.to.slice(0, 4) === day.slice(0, 4)),
  };
}
