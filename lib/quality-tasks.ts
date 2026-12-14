// Minőségügyi feladatlista (gépen felvett, kiosztott, prioritásos feladatok) és az öntéstervből jövő szerszámcserék
// első darabjának ellenőrzése. A PDA „Napi feladataim” menüje ezekből áll: elöl a szerszámcserék első darabjai.
import { z } from 'zod';
import type { State } from './model';
import { priorityOrder, type MaintenancePriority } from './field';
import { activeToolChanges, toolChangeWindow } from './preparation';

export type QualityTask = {
  id: string;
  title: string;
  note: string;
  /** kinek szól (üres: bárki a minőségügyből) */
  assignee: string;
  priority: MaintenancePriority;
  /** határidő (ÉÉÉÉ-HH-NN) */
  due?: string;
  status: 'open' | 'done';
  createdAt: string;
  createdBy: string;
  doneAt?: string;
  doneBy?: string;
  doneNote?: string;
  /** „plan:<tervtétel>”: a szerszámcsere első darabjának ellenőrzése (készre jelentéskor jön létre) */
  source?: string;
};
export const qualityTaskSchema = z.object({
  id: z.string().min(1).max(100),
  title: z.string().trim().min(1).max(300),
  note: z.string().max(2000),
  assignee: z.string().max(120),
  priority: z.enum(['urgent', 'high', 'normal', 'low']),
  due: z.string().regex(/^20\d\d-\d\d-\d\d$/).optional(),
  status: z.enum(['open', 'done']),
  createdAt: z.string().max(40),
  createdBy: z.string().max(120),
  doneAt: z.string().max(40).optional(),
  doneBy: z.string().max(120).optional(),
  doneNote: z.string().max(2000).optional(),
  source: z.string().max(200).optional(),
});
export const priorityColors: Record<MaintenancePriority, string> = {
  urgent: '#c62828',
  high: '#ef6c00',
  normal: '#1565c0',
  low: '#78909c',
};

export type ToolChangeCheck = {
  /** „plan:<tervtétel>” */
  id: string;
  date: string;
  arm: string;
  product: string;
  mold: string;
  /** az első darab munkakezdési ideje a NormaX gyártási adatból (ÓÓ:PP), ha már van */
  firstPiece?: string;
  done?: QualityTask;
};
/** Az öntéstervben jelölt szerszámcserék tegnaptól egy hétig, az első darab idejével és az ellenőrzés állapotával. */
export function toolChangeChecks(state: Pick<State, 'plans' | 'imports' | 'qualityTasks'>, today: string): ToolChangeCheck[] {
  const { from, to } = toolChangeWindow(today);
  const first = new Map<string, string>();
  for (const b of state.imports ?? [])
    for (const r of b.records)
      if (r.start && r.date >= from && r.date <= to) {
        const k = r.date + '|' + r.arm + '|' + r.product.trim().toLowerCase();
        if (!first.has(k) || r.start < first.get(k)!) first.set(k, r.start);
      }
  const done = new Map((state.qualityTasks ?? []).filter(t => t.source).map(t => [t.source!, t]));
  return activeToolChanges(state.plans, from, to)
    .filter(p => p.product)
    .map(p => ({
      id: 'plan:' + p.id,
      date: p.date,
      arm: p.arm,
      product: p.product,
      mold: p.mold,
      firstPiece: first.get(p.date + '|' + p.arm + '|' + p.product.trim().toLowerCase()),
      done: done.get('plan:' + p.id),
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.arm.localeCompare(b.arm));
}
export const taskOrder = (a: QualityTask, b: QualityTask) =>
  priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority) ||
  (a.due ?? '9999').localeCompare(b.due ?? '9999') ||
  a.createdAt.localeCompare(b.createdAt);
/** A kolléga napi feladatai: neki szóló vagy kiosztatlan nyitott feladatok, prioritás szerint. */
export const myTasks = (tasks: QualityTask[], me: string) =>
  tasks
    .filter(t => t.status === 'open' && !t.source && (!t.assignee || t.assignee.toLowerCase() === me.toLowerCase()))
    .sort(taskOrder);
/** Készre jelentés: a szerszámcsere-ellenőrzésnél új (kész) feladat jön létre a forrással. */
export function completeTask(
  state: Pick<State, 'plans' | 'imports' | 'qualityTasks'>,
  id: string,
  by: string,
  note: string,
  today: string,
  at = new Date().toISOString(),
): QualityTask[] {
  const tasks = state.qualityTasks ?? [];
  if (id.startsWith('plan:')) {
    const c = toolChangeChecks(state, today).find(x => x.id === id);
    if (!c) throw Error('Ez a szerszámcsere már nincs az öntéstervben.');
    if (c.done) return tasks;
    return [
      ...tasks,
      {
        id: crypto.randomUUID(),
        title: `Első darab ellenőrzése: ${c.arm} · ${c.product}`,
        note: `Szerszámcsere ${c.date}${c.mold ? ' · forma: ' + c.mold : ''}`,
        assignee: by,
        priority: 'urgent',
        status: 'done',
        createdAt: at,
        createdBy: by,
        doneAt: at,
        doneBy: by,
        doneNote: note,
        source: id,
      },
    ];
  }
  const t = tasks.find(x => x.id === id);
  if (!t) throw Error('A feladat már nem található.');
  if (t.status === 'done') return tasks;
  return tasks.map(x => (x.id === id ? { ...x, status: 'done' as const, doneAt: at, doneBy: by, doneNote: note } : x));
}
