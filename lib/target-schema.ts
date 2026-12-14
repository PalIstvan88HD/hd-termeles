import { z } from 'zod';
import { machineNorms, targetId, validTargetArms, calculatedTarget } from './targets.ts';
import { validReportRange } from './report.ts';
export const employeeTargetSchema = z
  .object({
    id: z.string(),
    date: z.string(),
    employee: z.string().trim().min(1).max(150),
    machine: z.enum(['Ferry', 'Orex', 'RisingSun']),
    armIds: z.array(z.string()).max(5),
    workedShifts: z.number().finite().min(0).max(2),
    perArm: z.number().finite().min(0).max(1000),
    referenceShifts: z.number().finite().min(1).max(2),
    expected: z.number().finite().min(0).max(100000),
    manual: z.boolean(),
    note: z.string().max(1000),
    updatedAt: z.string().optional(),
    updatedBy: z.string().optional(),
    rosterLinked: z.boolean().optional(),
  })
  .superRefine((t, ctx) => {
    if (
      !validReportRange(t.date, t.date) ||
      t.id !== targetId(t.date, t.employee, t.machine) ||
      !validTargetArms(t.machine, t.armIds) ||
      t.referenceShifts !== machineNorms[t.machine].referenceShifts
    )
      ctx.addIssue({ code: 'custom', message: 'Érvénytelen napi cél vagy öntőkar-hozzárendelés.' });
    const calculated = calculatedTarget(t.armIds, t.perArm, t.workedShifts, t.referenceShifts);
    if (!t.manual && (calculated === null || Math.abs(t.expected - calculated) > 1e-7))
      ctx.addIssue({ code: 'custom', message: 'A számított napi cél nem egyezik a rögzített értékkel.' });
  });
