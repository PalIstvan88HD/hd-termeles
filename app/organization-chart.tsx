'use client';
import EmployeeGroupBoard from './employee-group-board';
import { employeeKey, type EmployeePhotos } from '../lib/employees';
import { Printer, GitBranch } from 'lucide-react';
import { organizationTree, layoutOrganization, orgCard, orgText } from '../lib/organization';
import type { State } from '../lib/model';
export default function OrganizationChart({
  data,
  extra = [],
  photos = {},
  busy = false,
  save,
}: {
  data: State;
  extra?: string[];
  photos?: EmployeePhotos;
  busy?: boolean;
  save?: (state: State, message: string) => Promise<boolean>;
}) {
  const tree = organizationTree(data, extra),
    roots = tree.roots.filter(n => n.role === 'Tulajdonos' || n.children.length),
    loose = tree.roots.filter(n => n.role !== 'Tulajdonos' && !n.children.length),
    layout = layoutOrganization(roots);
  return (
    <section className="panel organization-chart">
      <div className="panel-head">
        <div>
          <h2>
            <GitBranch size={21} />
            Szervezeti felépítés
          </h2>
          <p>Közvetlen felettes alapján rendezett szervezeti fa · {tree.count} aktív kolléga</p>
        </div>
        <a className="button primary" href="/api/reports/organization" target="_blank" rel="noreferrer">
          <Printer size={16} />
          Szervezeti ábra · PDF / Nyomtatás
        </a>
      </div>
      <p className="footnote">
        A tulajdonosnál nincs felettes. A vezetőknél válaszd ki a Tulajdonos munkakört, a műszakvezetőknél a megfelelő
        vezetői munkakört, a beosztottaknál pedig a közvetlen felettes munkakörét. Az A/B/C/D műszak külön ágakon
        jelenik meg, az azonos munkakörű kollégák egymás alatt. A fa minden mentés után frissül. A csoportokat a
        műszakok összeállítása résznél módosíthatod.
      </p>
      {layout.boxes.some(n => n.name === 'Vezetői ág pontosítandó') && (
        <p className="notice">
          Egy felettesi munkakört többen töltenek be. A kollégákat műszakcsoport alapján rendeljük az ághoz; további
          eltérő vezetői feladatokhoz külön munkakört adhatsz meg.
        </p>
      )}
      {roots.some(r => r.role !== 'Tulajdonos') && (
        <p className="notice">Van olyan vezetői ág, amely még nincs a tulajdonos alá rendelve.</p>
      )}
      {roots.length ? (
        <div className="organization-scroll">
          <svg
            role="img"
            aria-label="Kollégák szervezeti fája"
            viewBox={`-12 -12 ${layout.width + 24} ${layout.height + 24}`}
            width={layout.width + 24}
            height={layout.height + 24}
          >
            <title>Szervezeti felépítés a megadott közvetlen felettesek szerint</title>
            {layout.lines.map((points, i) => (
              <polyline
                key={i}
                points={Array.from({ length: points.length / 2 }, (_, j) =>
                  points.slice(j * 2, j * 2 + 2).join(','),
                ).join(' ')}
                fill="none"
                stroke="#a4bdcc"
                strokeWidth={1.5}
              />
            ))}
            {layout.boxes.map(node => {
              const owner = node.role === 'Tulajdonos',
                leader = node.role.toLocaleLowerCase('hu').includes('vezető');
              return (
                <g key={node.key} transform={`translate(${node.x},${node.y})`}>
                  <title>{node.name + ' · ' + (node.role || 'Munkakör nincs megadva')}</title>
                  <rect
                    width={orgCard.width}
                    height={orgCard.height}
                    rx={9}
                    fill={
                      owner
                        ? '#174c66'
                        : node.role === 'Műszakcsoport'
                          ? node.shiftGroup === 'A'
                            ? '#dff3ed'
                            : node.shiftGroup === 'C'
                              ? '#fff1d1'
                              : node.shiftGroup === 'D'
                                ? '#fbe3ea'
                                : '#ece5fa'
                          : leader
                            ? '#e8f3fa'
                            : '#fff'
                    }
                    stroke={owner ? '#174c66' : '#c8dce8'}
                  />
                  <rect
                    width={4}
                    height={orgCard.height - 18}
                    x={0}
                    y={9}
                    rx={2}
                    fill={owner ? '#67c1d4' : leader ? '#3785ac' : '#69a893'}
                  />
                  {!node.key.startsWith('group:') && !node.key.startsWith('position:') && (
                    <>
                      <circle cx={35} cy={39} r={23} fill="#dceaf1" />
                      <text x={35} y={44} textAnchor="middle" fontSize={14} fill="#31576b">
                        {node.name
                          .split(/\s+/)
                          .map(n => n[0])
                          .slice(0, 2)
                          .join('')}
                      </text>
                      {photos[employeeKey(node.name)] && (
                        <image
                          href={
                            '/api/employees/photo?employee=' +
                            encodeURIComponent(employeeKey(node.name)) +
                            '&v=' +
                            encodeURIComponent(photos[employeeKey(node.name)].updatedAt)
                          }
                          x={12}
                          y={16}
                          width={46}
                          height={46}
                          preserveAspectRatio="xMidYMid slice"
                          onError={e => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      )}
                    </>
                  )}
                  {orgText(node.name, node.key.startsWith('group:') || node.key.startsWith('position:') ? 31 : 23)
                    .slice(0, 2)
                    .map((line, i) => (
                      <text
                        key={'n' + i}
                        x={node.key.startsWith('group:') || node.key.startsWith('position:') ? 15 : 69}
                        y={22 + i * 14}
                        fontSize={12}
                        fontWeight={600}
                        fill={owner ? '#fff' : '#204359'}
                      >
                        {line}
                      </text>
                    ))}
                  {orgText(node.role || 'Munkakör nincs megadva', 31)
                    .slice(0, 2)
                    .map((line, i) => (
                      <text
                        key={'r' + i}
                        x={node.key.startsWith('group:') || node.key.startsWith('position:') ? 15 : 69}
                        y={54 + i * 12}
                        fontSize={10}
                        fill={owner ? '#bddeeb' : '#648496'}
                      >
                        {line}
                      </text>
                    ))}
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <div className="notice">
          A szervezeti fa elkészítéséhez add meg a kollégák munkakörét és közvetlen felettesét.
        </div>
      )}
    </section>
  );
}
