import { qualityTaskSchema } from '../../../lib/quality-tasks';
import { withCastingChecks } from '../../../lib/casting-checks-store';
import { validCastingRows } from '../../../lib/casting-list';
import { validReportRange } from '../../../lib/report';
import { validateAfterwork, validateAfterworkAssignments } from '../../../lib/afterwork-plan';
import { inventoryUnit, validateMaterialInventory } from '../../../lib/material-stock';
import { validateProductionTeams } from '../../../lib/production-teams';
import { validateEmployeeOrganization, validateProfileAssignments } from '../../../lib/employee-profiles';
import { validateInactiveAssignments } from '../../../lib/employee-directory';
import { validateShiftEdits } from '../../../lib/shift-planning';
import { issuedWeeks } from '../../../lib/release-store';
import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '../../chatgpt-auth';
import seed from '../../../lib/seed.json';
import { z } from 'zod';
import { employeeTargetSchema } from '../../../lib/target-schema';
import { rosterAssignments, synchronizeRosterTargets } from '../../../lib/roster';
import type { TargetChange } from '../../../lib/targets';
import { readPayload } from '../../../lib/server-workspace';
import { validateToolStorage, MAX_MOVES } from '../../../lib/tool-storage';
import { validateTvItems, MAX_TV_ITEMS } from '../../../lib/tv-content';
const id = z.string().min(1).max(600);
const toolStorageSchema = z.object({
  warehouses: z
    .array(z.object({ id, name: z.string().min(1).max(100), note: z.string().max(1000).optional() }))
    .max(500),
  locations: z
    .array(
      z.object({
        id,
        warehouseId: id,
        code: z.string().min(1).max(50),
        capacity: z.number().int().min(1).max(999).nullable().optional(),
        note: z.string().max(1000).optional(),
      }),
    )
    .max(10000),
  placements: z
    .array(
      z.object({
        toolId: id,
        status: z.enum(['stored', 'machine', 'repair', 'out']),
        locationId: id.nullable().optional(),
        arm: z.string().max(100).optional(),
        since: z.string().max(100),
        note: z.string().max(1000).optional(),
      }),
    )
    .max(20000),
  moves: z
    .array(
      z.object({
        id,
        at: z.string().max(100),
        actor: z.string().max(200),
        toolId: id,
        from: z.string().max(400),
        to: z.string().max(400),
        note: z.string().max(1000).optional(),
      }),
    )
    .max(MAX_MOVES),
  items: z
    .array(
      z.object({
        id,
        category: z.enum(['form', 'hand']),
        sku: z.string().min(1).max(100),
        name: z.string().min(1).max(300),
        serialNumber: z.string().max(150).optional(),
        note: z.string().max(2000).optional(),
      }),
    )
    .max(20000)
    .optional(),
  assemblies: z.record(z.array(id).max(200)).optional(),
});
const day = z.string().regex(/^20\d\d-\d\d-\d\d$/);
const positive = z.number().finite().min(0).max(10000000);
const plan = z.object({
  half: z.enum(['a', 'b']).optional(),
  stacked: z.boolean().optional(),
  lids: z
    .array(z.object({ product: z.string().min(1).max(500), qty: z.number().min(0).max(1_000_000) }))
    .max(10)
    .optional(),
  prepHidden: z.boolean().optional(),
  prepRejected: z.string().max(2000).optional(),
  demandDetached: z.boolean().optional(),
  demandSkus: z.array(z.string().max(100)).max(1000).optional(),
  demandKey: z.string().max(600).optional(),
  id: z.string(),
  row: z.number().int().min(0).max(99).optional(),
  date: day,
  arm: z.string(),
  side: z.string(),
  product: z.string().min(1).max(500),
  productId: z.string().optional(),
  sku: z.string().max(100).optional(),
  mold: z.string(),
  qty: positive.nullable(),
  change: z.boolean(),
  note: z.string(),
  prep: z.enum(['Előkészítendő', 'Folyamatban', 'Előkészítve']),
  done: z.boolean(),
  updatedAt: z.string().optional(),
});
const shift = z.object({
  row: z.number().int().min(0).max(49).optional(),
  moved: z.boolean().optional(),
  id: z.string(),
  date: day,
  shift: z.enum(['Délelőtt', 'Délután']),
  area: z.string(),
  slot: z.string(),
  name: z.string(),
  status: z.enum(['Beosztva', 'Szabadság', 'Beteg', 'Próbanap']),
  hours: z.number().min(0).max(24),
  actual: z.number().min(0).max(24).nullable(),
});
const actual = z.object({
  date: day,
  arm: z.string(),
  product: z.string(),
  kind: z.string(),
  qty: positive,
  scrap: positive,
  employee: z.string().max(150).optional(),
  phase: z.string().max(500).optional(),
  customer: z.string().max(200).optional(),
  start: z
    .string()
    .regex(/^\d\d:\d\d$/)
    .optional(),
  end: z
    .string()
    .regex(/^\d\d:\d\d$/)
    .optional(),
});
const targetChangeSchema = z.object({
  id: z.string(),
  date: z.string(),
  targetId: z.string(),
  employee: z.string(),
  machine: z.enum(['Ferry', 'Orex', 'RisingSun']),
  before: employeeTargetSchema.nullable(),
  after: employeeTargetSchema.nullable(),
  at: z.string(),
  actor: z.string(),
});
const orderRow = z.object({
  key: z.string().min(1).max(600),
  name: z.string().min(1).max(500),
  ordered: positive.int(),
  ready: positive.int().nullable(),
  semi: positive.int().nullable(),
  kell: z.number().int().min(-10000000).max(10000000).nullable(),
  skus: z.array(z.string().max(100)).max(100),
  sourceRow: z.number().int().min(1),
});
const orderSnapshot = z
  .object({
    mode: z.literal('munka1').optional(),
    selection: z.literal('igen').optional(),
    id: z.string().uuid(),
    name: z.string().max(250),
    hash: z.string().max(100),
    importedAt: z.string(),
    stockDate: day,
    planningFrom: day,
    week: day.optional(),
    rows: z.array(orderRow).max(2000),
  })
  .refine(s => s.planningFrom >= s.stockDate, {
    message: 'A tervszámítás kezdete nem előzheti meg a készletfelvételt.',
  })
  .refine(
    s =>
      s.mode !== 'munka1' ||
      (validReportRange(s.stockDate, s.planningFrom) &&
        (s.rows.length > 0 || s.selection === 'igen') &&
        new Set(s.rows.map(r => r.key)).size === s.rows.length &&
        validCastingRows(s.rows)),
    { message: 'A Munka1 gyártási lista hiányos, ismétlődő vagy hibás dátumot tartalmaz.' },
  );
const orderSchema = z.object({
  checked: z.record(z.boolean()).optional(),
  dailyQty: z.record(z.number().int().min(1).max(500)).optional(),
  active: orderSnapshot.nullable(),
  history: z.array(orderSnapshot).max(10),
  mappings: z.record(z.object({ productId: z.string().max(600), productName: z.string().min(1).max(500) })),
  subtractSemi: z.boolean(),
});
const workKind = z.enum(['cast', 'assembly', 'purchase', 'ignore', 'review']);
const rawDemand = z.object({
  customer: z.string().max(300).optional(),
  lineId: z.string().max(100).optional(),
  orderedQty: positive.int().optional(),
  shippedQty: positive.int().nullable().optional(),
  reportedRemaining: positive.int().nullable().optional(),
  quantitySource: z.enum(['remaining', 'ordered-minus-shipped', 'ordered', 'manual-reviewed']).optional(),
  orderDate: day.optional(),
  dueDate: day.optional(),
  sku: z.string().min(1).max(100),
  name: z.string().min(1).max(500),
  qty: positive.int(),
  row: z.number().int().min(1),
  order: z.string().max(100).optional(),
  note: z.string().max(2000).optional(),
  parentSku: z.string().max(100).optional(),
  parentName: z.string().max(500).optional(),
  missingSku: z.boolean().optional(),
});
const demandFile = z
  .object({
    format: z.enum(['flat', 'backlog']).optional(),
    id: z.string().uuid(),
    name: z.string().max(250),
    at: z.string(),
    hash: z.string().max(100),
    rows: z.array(rawDemand).max(10000),
    ready: z.record(z.string().max(600), z.number().int().min(0).max(10000000)).optional(),
  })
  .refine(
    file => {
      if (file.format !== 'backlog') return true;
      const keys = new Set<string>();
      for (const r of file.rows) {
        if (!r.order || !r.lineId || r.orderedQty === undefined || !r.quantitySource) return false;
        const key = r.order + '|' + r.lineId;
        if (keys.has(key)) return false;
        keys.add(key);
        if (r.quantitySource === 'manual-reviewed') continue;
        const shipped = r.shippedQty ?? null,
          remaining = r.reportedRemaining ?? null;
        if (
          (shipped !== null && shipped > r.orderedQty) ||
          (remaining !== null && remaining > r.orderedQty) ||
          (shipped !== null && remaining !== null && r.orderedQty - shipped !== remaining)
        )
          return false;
        const expected = remaining ?? (shipped !== null ? r.orderedQty - shipped : r.orderedQty);
        if (r.qty !== expected) return false;
      }
      return true;
    },
    {
      message: 'A részletes megrendelésállomány hiányos, ismétlődő vagy ellenőrizetlen mennyiségi eltérést tartalmaz.',
    },
  );
const stockFile = z.object({
  id: z.string().uuid(),
  name: z.string().max(250),
  at: z.string(),
  hash: z.string().max(100),
  date: day,
  rows: z
    .array(
      z
        .object({
          sku: z.string().max(100),
          name: z.string().max(500),
          qty: z.number().finite().min(-10000000).max(10000000).nullable(),
          unit: z.string().max(30).optional(),
          color: z.string().max(100).optional(),
          group: z.string().max(200).optional(),
        })
        .refine(
          r => r.qty === null || Number.isInteger(r.qty) || ['kg', 't', 'g', 'l', 'm³'].includes(inventoryUnit(r.unit)),
          { message: 'Tört készlethez tömeg- vagy térfogategység szükséges.' },
        ),
    )
    .max(10000),
});
const manufacturingSchema = z
  .object({
    componentReviewSkus: z.array(z.string().max(100)).max(10000).optional(),
    orderTrendHistory: z
      .array(
        z.object({
          date: day,
          at: z.string(),
          name: z.string().max(250),
          hash: z.string().max(100),
          qty: z.number().finite().min(0).max(100000000000),
          lines: z.number().int().min(0).max(10000),
          orders: z.number().int().min(0).max(10000).nullable(),
        }),
      )
      .max(5000)
      .optional(),
    adjustments: z
      .record(
        z.object({
          qty: z.object({ value: positive.int(), baseline: positive.int().optional() }).optional(),
          stock: z.object({ value: positive.int(), baseline: positive.int().optional() }).optional(),
          need: z.object({ value: positive.int(), baseline: positive.int().optional() }).optional(),
          planned: z.object({ value: positive.int(), baseline: positive.int().optional() }).optional(),
          remaining: z.object({ value: positive.int(), baseline: positive.int().optional() }).optional(),
        }),
      )
      .optional(),
    approvals: z.record(z.object({ signature: z.string().max(100), at: z.string() })).optional(),
    excluded: z.record(z.boolean()).optional(),
    recipes: z.record(
      z
        .array(
          z.object({
            sku: z.string().min(1).max(100),
            name: z.string().min(1).max(500),
            perUnit: z.number().int().min(1).max(10000),
          }),
        )
        .min(1)
        .max(100),
    ),
    orders: demandFile.nullable(),
    components: demandFile.nullable(),
    stock: stockFile.nullable(),
    groups: z
      .array(
        z.object({
          id: z.string().min(1).max(200),
          name: z.string().min(1).max(500),
          kind: workKind,
          productId: z.string().max(600).optional(),
        }),
      )
      .max(10000),
    links: z.record(z.string().max(200)),
    stockLinks: z.record(z.string().max(200)),
    planningFrom: day,
    grossPlanning: z.boolean(),
    stockSource: z
      .object({
        url: z.literal(
          'https://hdrotatechhukft.sharepoint.com/sites/Minsgirnyts-Dabas/Lists/KeszletOsszesito/AllItems.aspx',
        ),
        listId: z.string().uuid(),
        viewId: z.string().uuid(),
      })
      .optional(),
    lastImports: z
      .array(z.object({ name: z.string().max(250), at: z.string(), type: z.string(), rows: z.number().int().min(0) }))
      .max(12),
  })
  .refine(m => !m.stock || m.planningFrom >= m.stock.date, {
    message: 'A tervszámítás kezdete nem előzheti meg a készlet napját.',
  });
const materialBatch = z
  .object({
    id: z.string().uuid(),
    name: z.string().max(250),
    at: z.string(),
    hash: z.string().max(100),
    from: day,
    to: day,
    sourceRows: z.number().int().min(0),
    materialRows: z.number().int().min(0),
    excludedRows: z.number().int().min(0),
    exportedAt: z.string().max(40).optional(),
    names: z.record(z.string().max(500)).optional(),
    records: z
      .array(
        z.object({
          date: day,
          sku: z.string().max(100),
          group: z.string().max(500),
          kg: z.number().finite().min(-1000000000).max(1000000000),
          off: z.literal(true).optional(),
        }),
      )
      .max(40000),
  })
  .refine(b => b.from <= b.to && b.records.every(r => r.date >= b.from && r.date <= b.to));
const schema = z.object({
  revision: z.number().int().min(0),
  message: z.string().min(1).max(500),
  state: z.object({
    afterworkWorkdays: z.record(z.object({ saturday: z.boolean(), sunday: z.boolean() })).optional(),
    afterworkTasks: z
      .array(
        z.object({
          id: z.string().uuid(),
          sourceId: z.string().min(1).max(200),
          name: z.string().min(1).max(500),
          skus: z.array(z.string().max(100)).max(10000),
          customers: z.array(z.string().max(300)).max(10000),
          qty: z.number().int().min(1).max(10000000),
          date: day.nullable(),
          assignee: z.string().max(150),
          note: z.string().max(2000),
          status: z.enum(['planned', 'progress', 'done']),
          createdAt: z.string().max(100),
        }),
      )
      .max(10000)
      .optional(),
    materialInventory: z
      .object({
        items: z
          .array(
            z.object({
              id: z.string().min(1).max(600),
              sku: z.string().max(100),
              name: z.string().min(1).max(500),
              color: z.string().min(1).max(100),
              unit: z.enum(['', 'kg', 't', 'g', 'db', 'l', 'm³']),
              visible: z.boolean(),
            }),
          )
          .max(10000),
        snapshot: stockFile.nullable().optional(),
      })
      .optional(),
    machineTeamNorms: z
      .array(
        z.object({
          from: day,
          values: z.object({
            Ferry: z.number().finite().positive().max(10000).nullable(),
            Orex: z.number().finite().positive().max(10000).nullable(),
            RisingSun: z.number().finite().positive().max(10000).nullable(),
          }),
          // délutáni norma (ha hiányzik, a délelőtti érvényes)
          pm: z
            .object({
              Ferry: z.number().finite().positive().max(10000).nullable(),
              Orex: z.number().finite().positive().max(10000).nullable(),
              RisingSun: z.number().finite().positive().max(10000).nullable(),
            })
            .optional(),
        }),
      )
      .max(1000)
      .optional(),
    productionTeams: z
      .array(
        z.object({
          id: z.string().min(1).max(150),
          teamId: z.string().min(1).max(150),
          name: z.string().min(1).max(150),
          machine: z.enum(['Ferry', 'Orex', 'RisingSun']),
          members: z.array(z.string().min(1).max(150)).length(2),
          from: day,
          to: day.nullable(),
          targetLoads: z.number().finite().positive().max(10000).nullable(),
        }),
      )
      .max(2000)
      .optional(),
    teamMaterials: z
      .array(
        z.object({
          id: z.string().min(1).max(150),
          date: day,
          assignmentId: z.string().min(1).max(150),
          kg: z.number().finite().min(0).max(1000000),
        }),
      )
      .max(10000)
      .optional(),
    qualityTasks: z.array(qualityTaskSchema).max(5000).optional(),
    qualityEntries: z
      .array(
        z.object({
          id: z.string().min(1).max(150),
          date: day,
          assignmentId: z.string().min(1).max(150),
          machine: z.enum(['Ferry', 'Orex', 'RisingSun']).optional(),
          product: z.string().min(1).max(500),
          defect: z.string().min(1).max(2000),
          qty: z.number().int().positive().max(100000),
          at: z.string().max(100),
        }),
      )
      .max(10000)
      .optional(),
    tvSettings: z
      .object({
        machines: z.boolean(),
        teams: z.boolean(),
        norms: z.boolean(),
        monthly: z.boolean(),
        quality: z.boolean(),
        monthlyMachines: z.boolean().optional(),
        teamRanking: z.boolean().optional(),
        workforce: z.boolean().optional(),
        materials: z.boolean().optional(),
        executive: z.boolean().optional(),
        castingPlan: z.boolean().optional(),
        shiftPlan: z.boolean().optional(),
        castingPlanNext: z.boolean().optional(),
        shiftPlanNext: z.boolean().optional(),
        toolChanges: z.boolean().optional(),
        unreleased: z.boolean().optional(),
        meoItems: z.boolean().optional(),
        meoStats: z.boolean().optional(),
        maintenance: z.boolean().optional(),
        meoDaily: z.boolean().optional(),
        meoBoard: z.boolean().optional(),
        safety: z.boolean().optional(),
        lastAccident: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$|^$/)
          .optional(),
        accidentRecord: z.number().int().min(0).max(100000).optional(),
        celebrations: z.boolean().optional(),
        seconds: z.number().int().min(10).max(120),
      })
      .optional(),
    shiftGroupRotation: z.object({ week: day, aShift: z.enum(['Délelőtt', 'Délután']) }).optional(),
    jobRoles: z.array(z.string().min(1).max(100)).max(200).optional(),
    employeeProfiles: z
      .record(
        z.object({
          role: z.string().max(100),
          shiftCount: z.union([z.literal(1), z.literal(2)]),
          manager: z.string().max(150).optional(),
          managerRole: z.string().max(100).optional(),
          shiftGroup: z
            .union([z.literal('A'), z.literal('B'), z.literal('C'), z.literal('D'), z.literal('')])
            .optional(),
          birthday: z
            .string()
            .regex(/^(\d{4}-)?(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$|^$/)
            .optional(),
          joined: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$|^$/)
            .optional(),
          // HR-adatok (címke → érték), pl. a SharePoint-adattáblából: elérhetőség, munkarend, jogosítványok, lejáratok
          hr: z.record(z.string().max(300)).optional(),
          children: z.number().int().min(0).max(20).optional(),
          disabledChildren: z.number().int().min(0).max(20).optional(),
          // plusz szabadság évenként (temetés, beteg gyermek, szülési stb.)
          extraLeave: z.record(z.object({ days: z.number().min(0).max(366), note: z.string().max(300) })).optional(),
          tvHidden: z.boolean().optional(),
        }),
      )
      .optional(),
    inactiveEmployees: z.array(z.string().min(1).max(150)).max(10000).optional(),
    materialImports: z.array(materialBatch).max(200).optional(),
    materialSelection: z.record(z.boolean()).optional(),
    shiftRows: z.record(z.number().int().min(0).max(50)).optional(),
    shiftWorkdays: z.record(z.object({ saturday: z.boolean().optional(), sunday: z.boolean().optional() })).optional(),
    shiftModes: z.record(z.union([z.literal(1), z.literal(2)])).optional(),
    workCalendarSources: z
      .record(z.string().regex(/^https:\/\/(?:njt\.jog\.gov\.hu|njt\.hu)\/jogszabaly\/[0-9A-Za-z.-]+$/))
      .optional(),
    manufacturing: manufacturingSchema.optional(),
    orderData: orderSchema.optional(),
    plannerWorkdays: z.record(z.object({ saturday: z.boolean(), sunday: z.boolean() })).optional(),
    plannerWeekends: z.record(z.boolean()).optional(),
    plannerRows: z.record(z.number().int().min(1).max(100)).optional(),
    catalog: z
      .array(
        z.object({
          weightKg: z.number().finite().min(0).max(100000).nullable().optional(),
          blackKg: z.number().finite().min(0).max(100000).nullable().optional(),
          naturalKg: z.number().finite().min(0).max(100000).nullable().optional(),
          colors: z
            .array(
              z.object({
                color: z.string().max(100),
                material: z.string().max(100).optional(),
                kg: z.number().finite().min(0).max(100000).nullable().optional(),
              }),
            )
            .max(20)
            .optional(),
          ovenMinutes: z.number().finite().min(0).max(1440).nullable().optional(),
          ovenTempC: z.number().finite().min(0).max(600).nullable().optional(),
          toolChangeNote: z.string().max(1000).optional(),
          serialNumber: z.string().max(150).optional(),
          webSuggestion: z
            .object({
              key: z
                .string()
                .regex(/^catalog-files\/[a-f0-9-]+$/)
                .optional(),
              name: z.string().max(250).optional(),
              type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']).optional(),
              size: z.number().int().min(0).max(20_000_000).optional(),
              title: z.string().max(500),
              page: z.string().url().max(1000),
              score: z.number().min(0).max(1),
              weightKg: z.number().finite().positive().max(100000).optional(),
              source: z.literal('pda').optional(),
            })
            .optional(),
          webRejected: z.array(z.string().max(1000)).max(20).optional(),
          arms: z.record(z.number().int().min(0).max(10_000_000)).optional(),
          lid: z.enum(['with-body', 'own']).optional(),
          webPrice: z
            .object({
              sku: z.string().max(100),
              url: z.string().url().max(500),
              net: z.number().finite().min(0).max(1e10),
              gross: z.number().finite().min(0).max(1e10),
              saleNet: z.number().finite().min(0).max(1e10).optional(),
              saleGross: z.number().finite().min(0).max(1e10).optional(),
              at: z.string().max(40),
            })
            .optional(),
          erp: z
            .object({
              name: z.string().max(500),
              group: z.string().max(300),
              unit: z.string().max(50),
              net: z.number().finite().nullable(),
              gross: z.number().finite().nullable(),
            })
            .optional(),
          id: z.string().min(1).max(600),
          kind: z.enum(['product', 'tool']),
          sku: z.string().max(100),
          name: z.string().min(1).max(500),
          toolIds: z.array(z.string()).max(100),
          note: z.string().max(5000),
          attachments: z
            .array(
              z.object({
                key: z.string().regex(/^catalog-files\/[a-f0-9-]+$/),
                name: z.string().max(250),
                type: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
                size: z.number().int().min(1).max(10000000),
              }),
            )
            .max(30),
        }),
      )
      .max(20000)
      .optional(),
    toolStorage: toolStorageSchema.optional(),
    tvItems: z
      .array(
        z.object({
          id,
          kind: z.enum(['announcement', 'image']),
          title: z.string().max(200),
          text: z.string().max(2000).optional(),
          tone: z.enum(['info', 'warning', 'success', 'celebration']),
          imageKey: z
            .string()
            .regex(/^tv-images\/[a-f0-9-]+$/)
            .optional(),
          from: day.optional(),
          to: day.optional(),
          active: z.boolean(),
        }),
      )
      .max(MAX_TV_ITEMS)
      .optional(),
    employeeTargets: z.array(employeeTargetSchema).max(30000).optional(),
    targetHistory: z.array(targetChangeSchema).max(2000).optional(),
    plans: z.array(plan).max(30000),
    shifts: z.array(shift).max(40000),
    imports: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          at: z.string(),
          dates: z.array(day),
          rows: z.number(),
          employeeColumn: z.boolean().optional(),
          records: z.array(actual),
        }),
      )
      .max(1000),
    weeks: z.record(z.object({ status: z.string(), at: z.string() })),
    employees: z.array(z.string()),
    products: z.array(z.string()),
    settings: z.object({ am: z.number().min(0).max(24), pm: z.number().min(0).max(24) }),
    audit: z.array(z.object({ at: z.string(), actor: z.string(), text: z.string() })).max(2000),
  }),
});
async function identity() {
  const user = await getChatGPTUser();
  return user ?? (process.env.NODE_ENV === 'development' ? { displayName: 'Helyi ellenőrzés' } : null);
}
export async function GET() {
  try {
    if (!(await identity())) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    const db = env.DB!;
    const select = () =>
      db
        .prepare('SELECT payload,revision FROM workspace WHERE id=?')
        .bind('rotatech')
        .first<{ payload: string; revision: number }>();
    // A kezdő seed csak akkor íródik be, ha még nincs munkaterület (korábban minden betöltéskor szerializáltuk).
    let row = await select();
    if (!row) {
      await db
        .prepare('INSERT OR IGNORE INTO workspace (id,payload,revision) VALUES (?,?,0)')
        .bind('rotatech', JSON.stringify(seed))
        .run();
      row = await select();
    }
    // A történeti adat (history.json) külön, gyorsítótárazható végponton érhető el: /api/history
    return Response.json(
      { state: await issuedWeeks(await readPayload(row!.payload, row!.revision)), revision: row!.revision },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'Az adatbázis nem érhető el. Próbáld újra.' }, { status: 500 });
  }
}
export async function PUT(req: Request) {
  try {
    const user = await identity();
    if (!user) return Response.json({ error: 'Bejelentkezés szükséges.' }, { status: 401 });
    if (req.headers.get('origin') && req.headers.get('origin') !== new URL(req.url).origin)
      return Response.json({ error: 'Érvénytelen kérés.' }, { status: 403 });
    const text = await req.text();
    // ~6 M karakter most; az importok gyarapodnak (kb. 56 k / nap), ezért bőven a jelenlegi fölé (≈180 db 180 kB-os rész)
    if (text.length > 32_000_000) return Response.json({ error: 'Túl nagy adatmennyiség.' }, { status: 413 });
    const raw = JSON.parse(text) as { patch?: unknown; state?: unknown; revision?: unknown; message?: unknown };
    const old = await env
      .DB!.prepare('SELECT payload,revision FROM workspace WHERE id=?')
      .bind('rotatech')
      .first<{ payload: string; revision: number }>();
    if (!old) return Response.json({ error: 'Előbb töltsd be az adatokat.' }, { status: 409 });
    const previous = await readPayload(old.payload, old.revision);
    // Részleges mentés: a kliens csak a megváltozott felső szintű kulcsokat küldi (pl. csak a terveket).
    // A többit a tárolt, azonos revíziójú állapotból egészítjük ki, így a teljes validáció és a revízióvédelem változatlan.
    const partial = raw.patch === true && !!raw.state && typeof raw.state === 'object' && !Array.isArray(raw.state);
    const sentKeys = partial ? Object.keys(raw.state as object) : [];
    if (partial) {
      if (raw.revision !== old.revision)
        return Response.json(
          {
            error:
              'Közben másik ablakból módosultak az adatok. Töltsd újra az oldalt; a mostani mentés nem írta felül őket.',
          },
          { status: 409 },
        );
      raw.state = { ...previous, ...(raw.state as object) };
    }
    const v = schema.safeParse(raw);
    if (!v.success)
      return Response.json({ error: 'Hibás adatok: ' + v.error.issues[0].path.join('.') }, { status: 400 });
    const { state, revision, message } = v.data;
    state.afterworkWorkdays ??= previous.afterworkWorkdays;
    state.afterworkTasks ??= previous.afterworkTasks;
    state.materialInventory ??= previous.materialInventory;
    state.machineTeamNorms ??= previous.machineTeamNorms;
    state.productionTeams ??= previous.productionTeams;
    state.teamMaterials ??= previous.teamMaterials;
    state.qualityEntries ??= previous.qualityEntries;
    state.qualityTasks ??= previous.qualityTasks;
    state.tvSettings ??= previous.tvSettings;
    if (state.tvSettings) {
      for (const key of [
        'monthlyMachines',
        'teamRanking',
        'workforce',
        'materials',
        'executive',
        'castingPlan',
        'shiftPlan',
        'castingPlanNext',
        'shiftPlanNext',
        'toolChanges',
        'unreleased',
        'meoItems',
        'meoStats',
        'maintenance',
        'meoDaily',
        'meoBoard',
        'safety',
        'celebrations',
      ] as const)
        state.tvSettings[key] ??= previous.tvSettings?.[key];
      state.tvSettings.lastAccident ??= previous.tvSettings?.lastAccident;
      state.tvSettings.accidentRecord ??= previous.tvSettings?.accidentRecord;
    }
    state.shiftGroupRotation ??= previous.shiftGroupRotation;
    state.jobRoles ??= previous.jobRoles;
    state.employeeProfiles ??= previous.employeeProfiles;
    for (const [key, profile] of Object.entries(state.employeeProfiles ?? {})) {
      profile.manager ??= previous.employeeProfiles?.[key]?.manager;
      profile.birthday ??= previous.employeeProfiles?.[key]?.birthday;
      profile.hr ??= previous.employeeProfiles?.[key]?.hr;
      profile.joined ??= previous.employeeProfiles?.[key]?.joined;
      profile.children ??= previous.employeeProfiles?.[key]?.children;
      profile.disabledChildren ??= previous.employeeProfiles?.[key]?.disabledChildren;
      profile.extraLeave ??= previous.employeeProfiles?.[key]?.extraLeave;
      profile.tvHidden ??= previous.employeeProfiles?.[key]?.tvHidden;
      profile.managerRole ??= previous.employeeProfiles?.[key]?.managerRole;
      profile.shiftGroup ??=
        profile.shiftCount === 2
          ? ['C', 'D'].includes(previous.employeeProfiles?.[key]?.shiftGroup ?? '')
            ? undefined
            : previous.employeeProfiles?.[key]?.shiftGroup
          : (['C', 'D'] as const).find(g => g === previous.employeeProfiles?.[key]?.shiftGroup);
    }
    state.inactiveEmployees ??= previous.inactiveEmployees;
    state.materialImports ??= previous.materialImports;
    state.materialSelection ??= previous.materialSelection;
    state.shiftRows ??= previous.shiftRows;
    state.shiftWorkdays ??= previous.shiftWorkdays;
    state.shiftModes ??= previous.shiftModes;
    state.workCalendarSources ??= previous.workCalendarSources;
    try {
      validateAfterwork(state.afterworkTasks ?? []);
      validateAfterworkAssignments(state, previous);
      validateMaterialInventory(state);
      validateProductionTeams(state);
      validateEmployeeOrganization(state);
      validateProfileAssignments(state, previous.shifts);
      validateShiftEdits(state.shifts, previous.shifts);
      validateInactiveAssignments(state.shifts, previous.shifts, state.inactiveEmployees);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 });
    }
    state.manufacturing ??= previous.manufacturing;
    if (state.manufacturing && previous.manufacturing) {
      state.manufacturing.componentReviewSkus ??= previous.manufacturing.componentReviewSkus;
      state.manufacturing.orderTrendHistory ??= previous.manufacturing.orderTrendHistory;
      state.manufacturing.adjustments ??= previous.manufacturing.adjustments;
      state.manufacturing.approvals ??= previous.manufacturing.approvals;
      state.manufacturing.excluded ??= previous.manufacturing.excluded;
    }
    state.orderData ??= previous.orderData;
    if (state.orderData) state.orderData.checked ??= previous.orderData?.checked;
    state.plannerWorkdays ??= previous.plannerWorkdays ?? {};
    state.plannerWeekends ??= previous.plannerWeekends ?? {};
    state.plannerRows ??= previous.plannerRows ?? {};
    state.catalog ??= previous.catalog ?? [];
    const ids = new Set<string>(),
      codes = new Set<string>();
    for (const item of state.catalog) {
      const code = item.kind + ':' + item.sku.trim().toLocaleLowerCase('hu');
      if (ids.has(item.id) || (item.sku && codes.has(code)))
        return Response.json({ error: 'Ismétlődő törzsadat-azonosító vagy cikkszám.' }, { status: 400 });
      ids.add(item.id);
      if (item.sku) codes.add(code);
    }
    for (const item of state.catalog) {
      if (item.toolIds.some(id => !state.catalog!.some(t => t.id === id && t.kind === 'tool')))
        return Response.json({ error: 'Ismeretlen szerszámkapcsolat.' }, { status: 400 });
    }
    state.tvItems ??= previous.tvItems;
    try {
      validateTvItems(state.tvItems);
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 400 });
    }
    state.toolStorage ??= previous.toolStorage;
    if (state.toolStorage) {
      // Törölt szerszám elhelyezése nem maradhat meg; az új mozgások mozgatója a bejelentkezett felhasználó.
      const toolIds = new Set([
        ...state.catalog.filter(t => t.kind === 'tool').map(t => t.id),
        ...(state.toolStorage.items ?? []).map(i => i.id),
      ]);
      state.toolStorage.placements = state.toolStorage.placements.filter(p => toolIds.has(p.toolId));
      if (state.toolStorage.assemblies)
        state.toolStorage.assemblies = Object.fromEntries(
          Object.entries(state.toolStorage.assemblies).filter(([castId]) =>
            state.catalog!.some(t => t.id === castId && t.kind === 'tool'),
          ),
        );
      const known = new Map((previous.toolStorage?.moves ?? []).map(m => [m.id, m.actor]));
      for (const m of state.toolStorage.moves) m.actor = known.get(m.id) ?? user.displayName;
      try {
        validateToolStorage(state.toolStorage, state.catalog);
      } catch (e) {
        return Response.json({ error: (e as Error).message }, { status: 400 });
      }
    }
    const priorTargets = previous.employeeTargets ?? [];
    const incomingTargets = state.employeeTargets ?? priorTargets;
    for (const t of incomingTargets) {
      if (
        t.rosterLinked &&
        !rosterAssignments(state.shifts, t.date).some(a => a.id === t.id && !a.conflict) &&
        !priorTargets.some(p => p.id === t.id)
      )
        return Response.json({ error: 'A napi célhoz előbb egyértelmű műszakbeosztás szükséges.' }, { status: 400 });
    }
    const nextTargets = synchronizeRosterTargets(incomingTargets, state.shifts, previous.shifts);
    const priorById = new Map(priorTargets.map(t => [t.id, t]));
    const nextIds = new Set(nextTargets.map(t => t.id));
    if (nextIds.size !== nextTargets.length)
      return Response.json({ error: 'Egy dolgozónak egy napra és gépre csak egy célja lehet.' }, { status: 400 });
    const changes: TargetChange[] = [];
    const at = new Date().toISOString();
    const content = (t: (typeof nextTargets)[number]) =>
      JSON.stringify({
        date: t.date,
        employee: t.employee,
        machine: t.machine,
        armIds: [...t.armIds].sort(),
        workedShifts: t.workedShifts,
        perArm: t.perArm,
        referenceShifts: t.referenceShifts,
        expected: t.expected,
        manual: t.manual,
        note: t.note,
        rosterLinked: t.rosterLinked ?? false,
      });
    state.employeeTargets = nextTargets.map(t => {
      const before = priorById.get(t.id);
      if (before && content(before) === content(t)) return before;
      const after = { ...t, updatedAt: at, updatedBy: user.displayName };
      changes.push({
        id: crypto.randomUUID(),
        date: t.date,
        targetId: t.id,
        employee: t.employee,
        machine: t.machine,
        before: before ?? null,
        after,
        at,
        actor: user.displayName,
      });
      return after;
    });
    for (const before of priorTargets) {
      if (!nextIds.has(before.id))
        changes.push({
          id: crypto.randomUUID(),
          date: before.date,
          targetId: before.id,
          employee: before.employee,
          machine: before.machine,
          before,
          after: null,
          at,
          actor: user.displayName,
        });
    }
    state.targetHistory = [...(previous.targetHistory ?? []), ...changes].slice(-2000);
    state.audit = [...previous.audit, { at: new Date().toISOString(), actor: user.displayName, text: message }].slice(
      -2000,
    );
    const serialized = JSON.stringify(state);
    const chunks: string[] = [];
    for (let i = 0; i < serialized.length; ) {
      let end = Math.min(i + 180000, serialized.length);
      const last = serialized.charCodeAt(end - 1);
      if (last >= 0xd800 && last <= 0xdbff) end--;
      chunks.push(serialized.slice(i, end));
      i = end;
    }
    const db = env.DB!;
    const operations = chunks.map((chunk, i) =>
      db
        .prepare(
          'INSERT OR REPLACE INTO workspace (id,payload,revision) SELECT ?,?,0 WHERE EXISTS (SELECT 1 FROM workspace WHERE id=? AND revision=?)',
        )
        .bind(`state:${revision + 1}:${i}`, chunk, 'rotatech', revision),
    );
    operations.push(
      db
        .prepare('DELETE FROM workspace WHERE id LIKE ? AND EXISTS (SELECT 1 FROM workspace WHERE id=? AND revision=?)')
        .bind(`state:${revision}:%`, 'rotatech', revision),
    );
    operations.push(
      db
        .prepare('UPDATE workspace SET payload=?,revision=revision+1 WHERE id=? AND revision=?')
        .bind(JSON.stringify({ chunks: chunks.length }), 'rotatech', revision),
    );
    const results = await db.batch(operations);
    if (!results.at(-1)!.meta.changes)
      return Response.json(
        {
          error:
            'Közben másik ablakból módosultak az adatok. Töltsd újra az oldalt; a mostani mentés nem írta felül őket.',
        },
        { status: 409 },
      );
    const final = await issuedWeeks(await withCastingChecks(state));
    if (partial) {
      // Válasz csak a ténylegesen változott kulcsokkal: a kliens a saját (azonos revíziójú) állapotára fésüli rá.
      // A napló és a célváltozás-előzmény csak a hozzáfűzött elemeket kapja; a kliens ugyanígy vágja 2000 elemre.
      const out: Record<string, unknown> = {},
        f = final as Record<string, unknown>,
        p = previous as unknown as Record<string, unknown>,
        same = (k: string) => JSON.stringify(f[k] ?? null) === JSON.stringify(p[k] ?? null);
      for (const k of sentKeys) if (k !== 'audit' && k !== 'targetHistory' && k in f) out[k] = f[k];
      out.weeks = final.weeks;
      for (const k of ['employeeProfiles', 'employeeTargets', 'toolStorage'])
        if (!(k in out) && !same(k)) out[k] = f[k];
      if (
        !('orderData' in out) &&
        JSON.stringify(final.orderData?.checked ?? null) !== JSON.stringify(previous.orderData?.checked ?? null)
      )
        out.orderData = final.orderData;
      for (const k of ['plannerWorkdays', 'plannerWeekends', 'plannerRows', 'catalog'])
        if (!(k in out) && p[k] === undefined) out[k] = f[k];
      return Response.json({
        patch: out,
        append: { audit: [state.audit.at(-1)], targetHistory: changes },
        revision: revision + 1,
      });
    }
    return Response.json({ state: final, revision: revision + 1 });
  } catch (e) {
    console.error(e);
    return Response.json({ error: 'A mentés nem sikerült. Az adataid nem változtak.' }, { status: 500 });
  }
}
