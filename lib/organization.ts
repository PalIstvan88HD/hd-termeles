import { employeeShiftGroup, shiftGroups, type ShiftGroup } from './employee-profiles';
import type { State } from './model';
import { employeeKey } from './employees';
import { activeEmployees } from './employee-directory';
export type OrganizationNode = {
  key: string;
  name: string;
  role: string;
  manager: string;
  children: OrganizationNode[];
  synthetic?: boolean;
  shiftGroup?: ShiftGroup;
};
const rank = (role: string) =>
  ['Tulajdonos', 'Termelésvezető', 'Karbantartás vezető', 'Minőségügyi vezető', 'Műszakvezető'].indexOf(role);
export function organizationTree(state: State, extra: string[] = []) {
  const names = activeEmployees(state, extra);
  for (const key of Object.keys(state.employeeProfiles ?? {})) {
    if (!(state.inactiveEmployees ?? []).includes(key) && !names.some(n => employeeKey(n) === key)) names.push(key);
  }
  const nodes = new Map<string, OrganizationNode>(),
    profiles = state.employeeProfiles ?? {};
  for (const name of names) {
    const key = employeeKey(name),
      p = profiles[key];
    nodes.set(key, {
      key,
      name,
      role: p?.role ?? '',
      manager: '',
      children: [],
      ...(employeeShiftGroup(p) ? { shiftGroup: employeeShiftGroup(p) as ShiftGroup } : {}),
    });
  }
  const realCount = nodes.size,
    defaultParent: Record<string, string> = {
      Termelésvezető: 'Tulajdonos',
      'Karbantartás vezető': 'Tulajdonos',
      'Minőségügyi vezető': 'Tulajdonos',
      Műszakvezető: 'Termelésvezető',
    };
  function resolve(role: string, group?: ShiftGroup, seen = new Set<string>()): string {
    if (seen.has(role)) return '';
    seen.add(role);
    const all = [...nodes.values()].filter(n => !n.synthetic && n.role === role),
      same = group ? all.filter(n => n.shiftGroup === group) : [],
      general = all.filter(n => !n.shiftGroup);
    // Egyetlen betöltő esetén a műszakcsoport nem számít (a vezető lehet pl. D műszakos, a beosztottak A/B/C-sek);
    // több betöltőnél az azonos csoportú, majd a csoport nélküli vezetőhöz kerül a kolléga.
    const target =
      all.length === 1 ? all[0] : same.length === 1 ? same[0] : general.length === 1 ? general[0] : undefined;
    if (target) return target.key;
    const key = 'position:' + role + ':' + (group ?? '');
    if (!nodes.has(key)) {
      const parent = defaultParent[role];
      nodes.set(key, {
        key,
        name: all.length ? 'Vezetői ág pontosítandó' : 'Betöltetlen munkakör',
        role,
        manager: parent ? resolve(parent, group, seen) : '',
        children: [],
        synthetic: true,
        ...(group ? { shiftGroup: group } : {}),
      });
    }
    return key;
  }
  for (const node of [...nodes.values()]) {
    const p = profiles[node.key];
    if (p?.managerRole) node.manager = resolve(p.managerRole, node.shiftGroup);
    else if (p?.managerRole === undefined && p?.manager)
      node.manager = nodes.has(p.manager) ? p.manager : resolve(profiles[p.manager]?.role ?? '', node.shiftGroup);
  }
  const roots: OrganizationNode[] = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(node.manager);
    if (parent && parent !== node) parent.children.push(node);
    else roots.push(node);
  }
  const visited = new Set<string>();
  function sort(rows: OrganizationNode[]) {
    rows.sort(
      (a, b) =>
        (rank(a.role) < 0 ? 99 : rank(a.role)) - (rank(b.role) < 0 ? 99 : rank(b.role)) ||
        (!a.role ? 1 : 0) - (!b.role ? 1 : 0) ||
        a.role.localeCompare(b.role, 'hu') ||
        a.name.localeCompare(b.name, 'hu'),
    );
    for (const row of rows) {
      if (visited.has(row.key)) {
        row.children = [];
        continue;
      }
      visited.add(row.key);
      sort(row.children);
    }
  }
  sort(roots);
  // Visual group headings do not change the actual reporting relationship.
  function groupChildren(node: OrganizationNode, inherited?: ShiftGroup) {
    const context = node.shiftGroup ?? inherited;
    for (const child of node.children) groupChildren(child, context);
    const grouped: OrganizationNode[] = [],
      plain: OrganizationNode[] = [];
    for (const group of shiftGroups) {
      const members = node.children.filter(n => n.shiftGroup === group && group !== context);
      if (members.length)
        grouped.push({
          key: 'group:' + node.key + ':' + group,
          name: group + ' műszak',
          role: 'Műszakcsoport',
          manager: node.key,
          children: members,
          synthetic: true,
          shiftGroup: group,
        });
    }
    for (const child of node.children) if (!grouped.some(g => g.children.includes(child))) plain.push(child);
    node.children = [...grouped, ...plain];
  }
  for (const root of roots) groupChildren(root);
  return { roots, unassigned: roots.filter(n => n.role !== 'Tulajdonos'), count: realCount };
}
export type OrganizationBox = {
  key: string;
  name: string;
  role: string;
  manager: string;
  x: number;
  y: number;
  shiftGroup?: ShiftGroup;
};
export type OrganizationLayout = {
  width: number;
  height: number;
  boxes: OrganizationBox[];
  lines: number[][];
  /** where the parent's connector enters this column (default: top card centre) */
  anchor?: number;
};
export const orgCard = { width: 260, height: 88, gap: 26, vertical: 44 };
export function layoutOrganization(roots: OrganizationNode[]): OrganizationLayout {
  const { width: cw, height: ch, gap, vertical } = orgCard;
  function stackLayout(nodes: OrganizationNode[]): OrganizationLayout {
    const rail = 6,
      left = 24,
      boxes: OrganizationBox[] = [],
      lines: number[][] = [];
    nodes.forEach((n, i) => {
      const y = i * (ch + 14);
      boxes.push({ ...n, x: left, y });
      lines.push([rail, y + ch / 2, left, y + ch / 2]);
    });
    lines.push([rail, 0, rail, (nodes.length - 1) * (ch + 14) + ch / 2]);
    return { width: cw + left, height: nodes.length * (ch + 14) - 14, boxes, lines, anchor: rail };
  }
  function branch(node: OrganizationNode): OrganizationLayout {
    if (!node.children.length) return { width: cw, height: ch, boxes: [{ ...node, x: 0, y: 0 }], lines: [] };
    if (node.children.every(c => !c.children.length)) {
      const width = cw + 30,
        boxes = [{ ...node, x: 15, y: 0 }],
        lines: number[][] = [];
      node.children.forEach((child, i) => {
        const y = ch + vertical + i * (ch + 14);
        boxes.push({ ...child, x: 30, y });
        lines.push([15 + cw / 2, ch, 15 + cw / 2, ch + 18, 8, ch + 18, 8, y + ch / 2, 30, y + ch / 2]);
      });
      return { width, height: ch + vertical + node.children.length * (ch + 14) - 14, boxes, lines };
    }
    // Same-role colleagues without own subordinates are stacked in one column, not spread side by side.
    const columns: OrganizationNode[][] = [];
    for (const child of node.children) {
      const stack = !child.children.length
        ? columns.find(c => !c[0].children.length && c[0].role === child.role)
        : undefined;
      if (stack) stack.push(child);
      else columns.push([child]);
    }
    const children = columns.map(c => (c.length === 1 ? branch(c[0]) : stackLayout(c))),
      width = Math.max(cw, children.reduce((n, c) => n + c.width, 0) + gap * (children.length - 1)),
      boxes: OrganizationBox[] = [{ ...node, x: (width - cw) / 2, y: 0 }],
      lines: number[][] = [];
    let x = 0;
    children.forEach(child => {
      const drop = x + (child.anchor ?? child.boxes[0].x + cw / 2);
      boxes.push(...child.boxes.map(n => ({ ...n, x: n.x + x, y: n.y + ch + vertical })));
      lines.push(...child.lines.map(l => l.map((v, i) => v + (i % 2 ? ch + vertical : x))));
      lines.push([width / 2, ch, width / 2, ch + vertical / 2, drop, ch + vertical / 2, drop, ch + vertical]);
      x += child.width + gap;
    });
    return { width, height: ch + vertical + Math.max(...children.map(c => c.height)), boxes, lines };
  }
  const parts = roots.map(branch),
    boxes: OrganizationBox[] = [],
    lines: number[][] = [];
  let x = 0;
  for (const part of parts) {
    boxes.push(...part.boxes.map(n => ({ ...n, x: n.x + x })));
    lines.push(...part.lines.map(l => l.map((v, i) => v + (i % 2 ? 0 : x))));
    x += part.width + gap;
  }
  return { width: Math.max(cw, x - gap), height: Math.max(ch, ...parts.map(p => p.height)), boxes, lines };
}
export function orgText(value: string, max = 27) {
  const lines: string[] = [];
  let current = '';
  for (const word of value.split(/\s+/)) {
    if (current && current.length + word.length + 1 > max) {
      lines.push(current);
      current = '';
    }
    current += (current ? ' ' : '') + word;
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}
