// Műszakvezetés: napi adatok a PDA-nak (beosztás, öntésterv, rögzített ellenőrzések), mentés, gépi átvezetés, PIN.
// A PDA-ról érkező mentéshez PIN-nel szerzett süti kell (ha be van állítva PIN); a gépi nézet csak olvas és nyugtáz.
import { env } from 'cloudflare:workers';
import { z } from 'zod';
import { readWorkspace, siteUser } from '../../../lib/server-workspace';
import { adjacentLeave, recipeInput, splitLeave, type LeadInput } from '../../../lib/lead';
import { allowancesFor } from '../../../lib/leave-rules';
import { approvalOf, leadAreaOf, leadCompliance, type LeadArea, leadBalances, leadDates, leadInput, leadSummary, type Attendance, type Leave, type LeaveApproval } from '../../../lib/lead';
import { activeEmployees } from '../../../lib/employee-directory';
import {
  checkPin,
  deleteLead,
  getAllowances,
  getLead,
  leavesOf,
  leadFirstDate,
  setAllowance,
  leadTicket,
  getHrEmail,
  setHrEmail,
  listLead,
  pinSet,
  saveLead,
  setLeadStatus,
  updateLeave,
  setPin,
  validTicket,
  ticketOf,
  LEAD_COOKIE,
} from '../../../lib/lead-store';
import { budapestToday, dateAdd, monday } from '../../../lib/model';
import { PUT as putState } from '../state/route';

const COOKIE = LEAD_COOKIE;
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });
const day = /^\d{4}-\d{2}-\d{2}$/;
const today = budapestToday;
const fail = (e: unknown) => {
  const err = e as Error & { status?: number };
  if (!err.status) console.error(e);
  return json({ error: err.message || 'A művelet nem sikerült.' }, err.status ?? 400);
};
// rossz PIN-próbálkozások kollégánként: 5 hiba után 5 perc szünet
const fails = new Map<string, { n: number; until: number }>();

async function leaveData(state: Awaited<ReturnType<typeof readWorkspace>>, year: string) {
  const leaves = await leavesOf(year);
  return {
    leave: leadBalances(activeEmployees(state), year, allowancesFor(activeEmployees(state), state.employeeProfiles, year, await getAllowances(year)), state.shifts, leaves, today()),
    leaves: leaves.slice(-500),
  };
}

export async function GET(req: Request) {
  if (!(await siteUser())) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  const q = new URL(req.url).searchParams;
  try {
    // gépi nézet: időszak rekordjai + összesítő
    if (q.get('view') === 'desk') {
      const from = q.get('from') ?? '',
        to = q.get('to') ?? '';
      if (!day.test(from) || !day.test(to) || from > to) return json({ error: 'Érvénytelen időszak.' }, 400);
      const records = await listLead(from, to, true);
      const inRange = records.filter(r => r.date >= from && r.date <= to);
      const year = to.slice(0, 4),
        state = await readWorkspace();
      return json({
        records,
        summary: leadSummary(inRange),
        compliance: leadCompliance(
          state.shifts
            .filter(s => s.date >= from && s.date <= to && s.name && leadAreaOf(s.area))
            .map(s => ({ date: s.date, shift: s.shift, tab: leadAreaOf(s.area) as LeadArea, name: s.name, status: s.status })),
          inRange,
          today(),
          undefined,
          (await leadFirstDate()) ?? today(),
        ),
        pinSet: await pinSet(),
        hrEmail: await getHrEmail(),
        year,
        ...(await leaveData(state, year)),
      });
    }
    // MEO receptúra-ellenőrzés (PIN nélkül): a napok öntésterve karonként + a rögzített ellenőrzések
    if (q.get('view') === 'recipe') {
      const from = q.get('from') ?? q.get('date') ?? '',
        to = q.get('to') ?? from;
      if (!day.test(from) || !day.test(to) || from > to) return json({ error: 'Érvénytelen időszak.' }, 400);
      const state = await readWorkspace();
      return json({
        plans: state.plans
          .filter(p => p.date >= from && p.date <= to)
          .map(p => ({ date: p.date, arm: p.arm, side: p.side, product: p.product, mold: p.mold })),
        records: (await listLead(from, to)).filter(r => r.kind === 'recipe'),
      });
    }
    // gépi szabadság- és betegnaptár: az év szabadságai, a hónap betegnapjai, a keretek
    if (q.get('view') === 'absences') {
      const month = q.get('month') ?? '';
      if (!/^\d{4}-\d{2}$/.test(month)) return json({ error: 'Érvénytelen hónap.' }, 400);
      const year = month.slice(0, 4),
        state = await readWorkspace();
      return json({
        leaves: (await leavesOf(year)).map(l => ({ id: l.id, ref: l.ref, date: l.date, data: l.data })),
        sick: (await listLead(year + '-01-01', year + '-12-31')).filter(r => r.kind === 'sick').map(r => ({ ref: r.ref, date: r.date })),
        // a műszakbeosztásban „Szabadság” / „Beteg” napok (a PDA szabadság-áttekintéséhez; a gépi naptár a state-ből veszi)
        shiftDays: state.shifts
          .filter(s => s.date.startsWith(year) && s.name && (s.status === 'Szabadság' || s.status === 'Beteg'))
          .map(s => ({ ref: s.name, date: s.date, status: s.status })),
        // tényleges keretek (kézi vagy törvényi + plusz) és a kézzel megadottak (a táblában szerkeszthető mezőkhöz)
        allowances: allowancesFor(activeEmployees(state), state.employeeProfiles, year, await getAllowances(year)),
        sickAllowances: allowancesFor(activeEmployees(state), state.employeeProfiles, year, await getAllowances(year, 'sick'), 'sick'),
        manual: await getAllowances(year),
        manualSick: await getAllowances(year, 'sick'),
      });
    }
    // jóváhagyott szabadságok az automatikus műszakbeosztáshoz (PIN nélkül, csak olvasás)
    if (q.get('view') === 'leaves') {
      const year = q.get('year') ?? '';
      if (!/^\d{4}$/.test(year)) return json({ error: 'Érvénytelen év.' }, 400);
      return json({
        leaves: (await leavesOf(year)).map(l => ({ ref: l.ref, date: l.date, data: l.data })),
        // a gépi naptárban rögzített betegnapok (az automatikus beosztás „Beteg” csempét tesz)
        sick: (await listLead(year + '-01-01', year + '-12-31')).filter(r => r.kind === 'sick').map(r => ({ ref: r.ref, date: r.date })),
      });
    }
    // PDA: egy terület korábbi műszakátadásai (az utolsó 60 nap, legújabb elöl)
    if (q.get('view') === 'handovers') {
      const until = q.get('until') ?? '',
        area = q.get('area') ?? '';
      if (!day.test(until)) return json({ error: 'Érvénytelen nap.' }, 400);
      if (!(await validTicket(ticketOf(req)))) return json({ locked: true }, 403);
      const recs = (await listLead(dateAdd(until, -60), until)).filter(r => r.kind === 'handover' && r.area === area);
      return json({ records: recs.sort((a, b) => b.date.localeCompare(a.date) || b.shift.localeCompare(a.shift)).slice(0, 60) });
    }
    const date = q.get('date') ?? '';
    if (!day.test(date)) return json({ error: 'Érvénytelen nap.' }, 400);
    if (!(await validTicket(ticketOf(req)))) return json({ locked: true }, 403);
    const state = await readWorkspace();
    // a délutáni műszakot a következő (4 napon belüli) beosztott nap délelőttje veszi át
    const nextDate = state.shifts
      .filter(s => s.date > date && s.date <= dateAdd(date, 4) && s.name && leadAreaOf(s.area))
      .reduce((m, s) => (!m || s.date < m ? s.date : m), '');
    return json({
      rosterNext: state.shifts
        .filter(s => s.date === nextDate && s.name && leadAreaOf(s.area))
        .map(s => ({ name: s.name, shift: s.shift, area: s.area, tab: leadAreaOf(s.area), status: s.status, hours: s.hours })),
      nextDate,
      roster: state.shifts
        .filter(s => s.date === date && s.name && leadAreaOf(s.area))
        .map(s => ({ name: s.name, shift: s.shift, area: s.area, tab: leadAreaOf(s.area), status: s.status, hours: s.hours })),
      plans: state.plans
        .filter(p => p.date === date)
        .map(p => ({ id: p.id, arm: p.arm, side: p.side, product: p.product, mold: p.mold, qty: p.qty, change: p.change, note: p.note, row: p.row ?? 0 })),
      issued: state.weeks[monday(date)]?.status === 'Kiadott',
      afterwork: (state.afterworkTasks ?? [])
        .filter(t => t.date === date)
        .map(t => ({ id: t.id, name: t.name, qty: t.qty, assignee: t.assignee, status: t.status, note: t.note })),
      records: await listLead(date, date),
      ...(await leaveData(state, date.slice(0, 4))),
    });
  } catch (e) {
    return fail(e);
  }
}

const moveInput = z.object({
  date: z.string().regex(/^20\d\d-\d\d-\d\d$/),
  name: z.string().trim().min(1).max(80),
  shift: z.enum(['Délelőtt', 'Délután']),
  area: z.enum(['Műszakvezető', 'Ferry', 'Orex', 'RisingSun', 'Raktár', 'Karbantartás', 'Utómunka']),
});
/** Állapot átvezetése a műszakbeosztásba: a kolléga adott napi beosztásai `from` állapotból `to`-ba. */
async function syncShifts(name: string, dates: string[], from: string[], to: string, url: string, message: string) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await env.DB!.prepare('SELECT revision FROM workspace WHERE id=?').bind('rotatech').first<{ revision: number }>();
    const state = await readWorkspace();
    let n = 0;
    const shifts = state.shifts.map(s => (dates.includes(s.date) && s.name === name && from.includes(s.status) ? (n++, { ...s, status: to }) : s));
    if (!n) return 0;
    const r = await putState(
      new Request(new URL('/api/state', url), {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          patch: true,
          state: { shifts },
          revision: row?.revision ?? 0,
          message,
        }),
      }),
    );
    if (r.ok) return n;
    if (r.status !== 409)
      throw Error('A műszakbeosztás nem frissíthető: ' + (((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? r.status));
  }
  throw Error('A műszakbeosztást közben módosították, próbáld újra.');
}

export async function POST(req: Request) {
  const user = await siteUser();
  if (!user) return json({ error: 'Bejelentkezés szükséges.' }, 401);
  if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
    return json({ error: 'Érvénytelen kérés.' }, 403);
  try {
    const text = await req.text();
    if (text.length > 32000) return json({ error: 'Túl nagy kérés.' }, 413);
    const b = JSON.parse(text) as { op?: string; pin?: unknown; record?: unknown; id?: unknown; status?: unknown; reply?: unknown };
    const by = user.displayName;
    if (b.op === 'unlock') {
      const f = fails.get(by);
      if (f && f.until > Date.now()) return json({ error: 'Túl sok hibás próbálkozás. Várj 5 percet.' }, 429);
      if (typeof b.pin !== 'string' || !(await checkPin(b.pin))) {
        const n = (f?.n ?? 0) + 1;
        fails.set(by, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 });
        console.log(`Műszakvezetés: hibás PIN (${by})`);
        return json({ error: 'Hibás PIN-kód.' }, 403);
      }
      fails.delete(by);
      const https = new URL(req.url).protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
      return json({ ok: true }, 200, {
        'set-cookie': `${COOKIE}=${await leadTicket()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=34560000${https ? '; Secure' : ''}`,
      });
    }
    if (b.op === 'recipe') {
      const p = recipeInput.safeParse(b.record);
      if (!p.success) return json({ error: p.error.issues[0]?.message ?? 'Hibás adatok.' }, 400);
      const { date, machine, arm, data } = p.data;
      const record = await saveLead({ kind: 'recipe', date, shift: '', area: machine, ref: arm, data } as unknown as LeadInput, by);
      return json({ record });
    }
    if (b.op === 'lock')
      return json({ ok: true }, 200, { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0` });
    if (b.op === 'save') {
      if (!(await validTicket(ticketOf(req)))) return json({ error: 'Add meg a műszakvezetői PIN-kódot.', locked: true }, 403);
      const p = leadInput.safeParse(b.record);
      if (!p.success) return json({ error: 'Hiányos vagy hibás adatok: ' + p.error.issues[0]?.path.join('.') }, 400);
      const prev =
        p.data.kind === 'attendance'
          ? ((await getLead(['attendance', p.data.date, p.data.shift, p.data.area, p.data.ref].join('|')))?.data as Attendance | undefined)
          : undefined;
      if (p.data.kind === 'leave') {
        if (p.data.data.to < p.data.date) return json({ error: 'Az utolsó nap nem lehet az első előtt.' }, 400);
        if (p.data.data.to.slice(0, 4) !== p.data.date.slice(0, 4))
          return json({ error: 'Évhatáron átnyúló szabadságot két részletben rögzíts.' }, 400);
        Object.assign(p.data.data, { days: leadDates(p.data.date, p.data.data.to).length, approval: 'pending' } satisfies Partial<Leave>);
      }
      const record = await saveLead(p.data, by);
      let synced = 0;
      if (p.data.kind === 'attendance') {
        const sick = p.data.data.status === 'sick';
        if (sick !== (prev?.status === 'sick'))
          synced = await syncShifts(
            p.data.ref,
            [p.data.date],
            sick ? ['Beosztva', 'Próbanap'] : ['Beteg'],
            sick ? 'Beteg' : 'Beosztva',
            req.url,
            `Műszakvezetés (${by}): ${p.data.ref} ${p.data.date} → ${sick ? 'Betegszabadság' : 'Beosztva (betegség visszavonva)'}`,
          );
      }
      // átadás lezárásakor: a beosztott (átadó) kollégák, akiknél nincs eltérés rögzítve, „Időben” érkeztek
      if (p.data.kind === 'handover' && p.data.data.done)
        for (const name of p.data.data.giver ?? []) {
          const key = ['attendance', p.data.date, p.data.shift, p.data.area, name].join('|');
          if (!(await getLead(key)))
            await saveLead(
              { kind: 'attendance', date: p.data.date, shift: p.data.shift, area: p.data.area, ref: name, data: { status: 'ontime', lateMin: 0, starter: false, ppe: null, note: '' } } as LeadInput,
              by,
            );
        }
      return json({ record, synced });
    }
    // PDA: kolléga áthelyezése a napi beosztásban más gépre / területre / műszakba (beugrónál új beosztás)
    if (b.op === 'move') {
      if (!(await validTicket(ticketOf(req)))) return json({ error: 'Add meg a műszakvezetői PIN-kódot.', locked: true }, 403);
      const m = moveInput.safeParse(b);
      if (!m.success) return json({ error: 'Hiányos adatok.' }, 400);
      const { date, name, shift, area } = m.data;
      for (let attempt = 0; attempt < 3; attempt++) {
        const row = await env.DB!.prepare('SELECT revision FROM workspace WHERE id=?').bind('rotatech').first<{ revision: number }>();
        const state = await readWorkspace();
        const mine = state.shifts.find(x => x.date === date && x.name === name && x.status !== 'Szabadság' && x.status !== 'Beteg');
        const used = new Set(state.shifts.filter(x => x.date === date && x.shift === shift && x.area === area && x.id !== mine?.id).map(x => x.row ?? 0));
        let r0 = 0;
        while (used.has(r0)) r0++;
        const placed = { date, shift, area, row: r0, slot: r0 + 1 + '. hely', moved: true };
        const shifts = mine
          ? state.shifts.map(x => (x.id === mine.id ? { ...x, ...placed, actual: null } : x))
          : [...state.shifts, { id: crypto.randomUUID(), name, status: 'Beosztva', hours: 8, actual: null, ...placed }];
        const r = await putState(
          new Request(new URL('/api/state', req.url), {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              patch: true,
              state: { shifts },
              revision: row?.revision ?? 0,
              message: `Műszakvezetés (${by}): ${name} ${date} → ${area} · ${shift}${mine ? ' (áthelyezve: ' + mine.area + ' · ' + mine.shift + ')' : ' (beugró)'}`,
            }),
          }),
        );
        if (r.ok) return json({ ok: true });
        if (r.status !== 409)
          return json({ error: 'A műszakbeosztás nem frissíthető: ' + (((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? r.status) }, 400);
      }
      return json({ error: 'A műszakbeosztást közben módosították, próbáld újra.' }, 409);
    }
    if (b.op === 'delete') {
      const r = typeof b.id === 'string' ? await getLead(b.id) : null;
      if (!r) return json({ error: 'A tétel nem található.' }, 404);
      if (r.kind !== 'change' && r.kind !== 'worksheet' && r.kind !== 'leave' && r.kind !== 'recipe')
        return json({ error: 'Csak visszajelzés, munkalapkérés és szabadság törölhető.' }, 400);
      await deleteLead(r.id);
      // a szabadság visszavonásakor a beosztás érintett napjai újra „Beosztva”
      if (r.kind === 'leave' && approvalOf(r.data as Leave) === 'approved') {
        const l = r.data as Leave;
        await syncShifts(r.ref, leadDates(r.date, l.to), ['Szabadság'], 'Beosztva', req.url, `Szabadság visszavonva (${by}): ${r.ref} ${r.date} – ${l.to}`);
      }
      return json({ ok: true });
    }
    // gépi oldal: átvezetve / kiadva
    if (b.op === 'status') {
      if (typeof b.id !== 'string' || (b.status !== 'open' && b.status !== 'done')) return json({ error: 'Érvénytelen művelet.' }, 400);
      const reply = typeof b.reply === 'string' ? b.reply.trim().slice(0, 500) : '';
      const r = await setLeadStatus(b.id, b.status, reply);
      return r ? json({ record: r }) : json({ error: 'A tétel nem található.' }, 404);
    }
    // gépi oldal: szabadságkérelem javítása és döntés (jóváhagyáskor a beosztás „Szabadság”, visszavonáskor vissza)
    if (b.op === 'leave-edit') {
      const x = b as { id?: unknown; ref?: unknown; date?: unknown; to?: unknown; note?: unknown; approval?: unknown };
      const old = typeof x.id === 'string' ? await getLead(x.id) : null;
      if (!old || old.kind !== 'leave') return json({ error: 'A kérelem nem található.' }, 404);
      const ref = typeof x.ref === 'string' ? x.ref.trim().slice(0, 80) : '',
        date = typeof x.date === 'string' ? x.date : '',
        to = typeof x.to === 'string' ? x.to : '',
        note = typeof x.note === 'string' ? x.note.trim().slice(0, 1000) : '',
        approval = x.approval as LeaveApproval;
      if (!ref || !day.test(date) || !day.test(to) || !['pending', 'approved', 'rejected'].includes(approval))
        return json({ error: 'Hiányos adatok.' }, 400);
      if (to < date) return json({ error: 'Az utolsó nap nem lehet az első előtt.' }, 400);
      if (to.slice(0, 4) !== date.slice(0, 4)) return json({ error: 'Évhatáron átnyúló szabadságot két részletben rögzíts.' }, 400);
      const prev = old.data as Leave,
        wasOn = approvalOf(prev) === 'approved',
        isOn = approval === 'approved';
      const decided = approval !== approvalOf(prev) ? { decidedBy: by, decidedAt: new Date().toISOString() } : {};
      const record = await updateLeave(old.id, ref, date, {
        ...prev,
        to,
        note,
        approval,
        days: leadDates(date, to).length,
        ...decided,
      });
      const label = `${ref} ${date} – ${to}`;
      if (wasOn && isOn && old.ref === ref && old.date === date && prev.to === to) return json({ record });
      if (wasOn)await syncShifts(old.ref, leadDates(old.date, prev.to), ['Szabadság'], 'Beosztva', req.url, `Szabadság módosítva (${by}): ${old.ref} ${old.date} – ${prev.to}`);
      if (isOn)
        await syncShifts(ref, leadDates(date, to), ['Beosztva', 'Próbanap'], 'Szabadság', req.url, `Szabadság jóváhagyva (${by}): ${label}`);
      return json({ record });
    }
    // gépi oldal: jóváhagyott szabadság felvétele (pl. a jelenléti ív átvétele); ugyanaz a szakasz kétszer nem kerül be
    if (b.op === 'leave-add') {
      const p = leadInput.safeParse({ kind: 'leave', ...(b.record as object) });
      if (!p.success || p.data.kind !== 'leave') return json({ error: 'Hiányos vagy hibás adatok.' }, 400);
      const { ref, date } = p.data,
        to = p.data.data.to;
      if (to < date || to.slice(0, 4) !== date.slice(0, 4)) return json({ error: 'Érvénytelen időszak (egy éven belül).' }, 400);
      if ((await leavesOf(date.slice(0, 4))).some(l => l.ref === ref && l.date === date && (l.data as Leave).to === to))
        return json({ duplicate: true });
      const at = new Date().toISOString();
      Object.assign(p.data.data, {
        days: leadDates(date, to).length,
        approval: 'approved',
        decidedBy: by,
        decidedAt: at,
      } satisfies Partial<Leave>);
      const record = await saveLead(p.data, by);
      const synced = await syncShifts(ref, leadDates(date, to), ['Beosztva', 'Próbanap'], 'Szabadság', req.url, `Szabadság rögzítve (${by}): ${ref} ${date} – ${to}`);
      return json({ record, synced });
    }
    // gépi szabadság- és betegnaptár: egy nap beállítása (szabadság / betegállomány / üres); a beosztás csempéje követi
    if (b.op === 'absence-day') {
      const x = b as { ref?: unknown; date?: unknown; type?: unknown };
      const ref = typeof x.ref === 'string' ? x.ref.trim().slice(0, 80) : '',
        date = typeof x.date === 'string' ? x.date : '',
        type = x.type;
      if (!ref || !day.test(date) || !['leave', 'sick', ''].includes(type as string)) return json({ error: 'Hiányos adatok.' }, 400);
      if (type === 'leave' && !leadDates(date, date).length) return json({ error: 'Szabadság csak munkanapra rögzíthető.' }, 400);
      const year = date.slice(0, 4);
      const mine = (await leavesOf(year)).filter(l => l.ref === ref && approvalOf(l.data as Leave) !== 'rejected');
      const covering = mine.find(l => l.date <= date && (l.data as Leave).to >= date);
      const sickId = ['sick', date, '', '', ref].join('|');
      const at = new Date().toISOString();
      // 1. a nap kivétele a szabadságszakaszból (betegnél és törlésnél)
      if (covering && type !== 'leave') {
        const parts = splitLeave(covering.date, (covering.data as Leave).to, date);
        if (!parts.length) await deleteLead(covering.id);
        else {
          await updateLeave(covering.id, ref, parts[0].from, { ...(covering.data as Leave), to: parts[0].to, days: leadDates(parts[0].from, parts[0].to).length });
          if (parts[1])
            await saveLead({ kind: 'leave', date: parts[1].from, shift: '', area: '', ref, data: { to: parts[1].to, note: (covering.data as Leave).note, days: leadDates(parts[1].from, parts[1].to).length, approval: 'approved', decidedBy: by, decidedAt: at } as LeadInput['data'] } as LeadInput, by);
        }
      }
      // 2. szabadság: új nap (a szomszédos szakaszhoz fűzve, ha van)
      if (type === 'leave' && !covering) {
        const { before, after } = adjacentLeave(mine as { id: string; date: string; data: Leave }[], date);
        if (before && after) {
          await updateLeave(before.id, ref, before.date, { ...before.data, to: after.data.to, days: leadDates(before.date, after.data.to).length });
          await deleteLead(after.id);
        } else if (before) await updateLeave(before.id, ref, before.date, { ...before.data, to: date, days: leadDates(before.date, date).length });
        else if (after) await updateLeave(after.id, ref, date, { ...after.data, days: leadDates(date, after.data.to).length });
        else
          await saveLead({ kind: 'leave', date, shift: '', area: '', ref, data: { to: date, note: 'Gépi naptár', days: 1, approval: 'approved', decidedBy: by, decidedAt: at } as LeadInput['data'] } as LeadInput, by);
      }
      // 3. betegállomány
      if (type === 'sick') await saveLead({ kind: 'sick', date, shift: '', area: '', ref, data: { note: '' } }, by);
      else await deleteLead(sickId);
      const to = type === 'leave' ? 'Szabadság' : type === 'sick' ? 'Beteg' : 'Beosztva';
      const synced = await syncShifts(ref, [date], ['Beosztva', 'Próbanap', 'Szabadság', 'Beteg'], to, req.url, `Szabadság- és betegnaptár (${by}): ${ref} ${date} → ${type === 'leave' ? 'Szabadság' : type === 'sick' ? 'Betegállomány' : 'törölve'}`);
      return json({ ok: true, synced });
    }
    if (b.op === 'allowance') {
      const x = b as { year?: unknown; name?: unknown; days?: unknown; kind?: unknown };
      if (typeof x.year !== 'string' || !/^\d{4}$/.test(x.year) || typeof x.name !== 'string' || !x.name.trim())
        return json({ error: 'Érvénytelen kérés.' }, 400);
      if (x.days !== null && (typeof x.days !== 'number' || !Number.isFinite(x.days) || x.days < 0 || x.days > 366))
        return json({ error: 'A keret 0–366 nap lehet.' }, 400);
      await setAllowance(x.year, x.name.trim(), x.days === null ? null : Math.round(x.days * 2) / 2, x.kind === 'sick' ? 'sick' : 'leave');
      return json({ ok: true });
    }
    if (b.op === 'hr-email') {
      const email = typeof (b as { email?: unknown }).email === 'string' ? (b as { email: string }).email.trim() : '';
      if (email && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/.test(email)) return json({ error: 'Érvénytelen e-mail cím.' }, 400);
      await setHrEmail(email.slice(0, 200));
      return json({ ok: true });
    }
    if (b.op === 'pin') {
      if (b.pin !== null && (typeof b.pin !== 'string' || !/^\d{4,8}$/.test(b.pin)))
        return json({ error: 'A PIN 4–8 számjegy legyen.' }, 400);
      // beállított PIN cseréje vagy kikapcsolása csak a jelenlegi PIN ismeretében (különben bárki kikapcsolhatná)
      if (await pinSet()) {
        const f = fails.get(by);
        if (f && f.until > Date.now()) return json({ error: 'Túl sok hibás próbálkozás. Várj 5 percet.' }, 429);
        const old = (b as { oldPin?: unknown }).oldPin;
        if (typeof old !== 'string' || !(await checkPin(old))) {
          const n = (f?.n ?? 0) + 1;
          fails.set(by, { n: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 });
          console.log(`Műszakvezetés: PIN-csere hibás jelenlegi PIN-nel (${by})`);
          return json({ error: 'A jelenlegi PIN-kód hibás.' }, 403);
        }
        fails.delete(by);
      }
      await setPin(b.pin as string | null);
      console.log(`Műszakvezetés: PIN ${b.pin === null ? 'kikapcsolva' : 'beállítva'} (${by})`);
      return json({ ok: true, pinSet: b.pin !== null });
    }
    return json({ error: 'Ismeretlen művelet.' }, 400);
  } catch (e) {
    return fail(e);
  }
}
