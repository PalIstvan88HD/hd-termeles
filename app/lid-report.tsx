'use client';
import PinnedChart from './pinned-chart';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { LidReport as LidReportData } from '../lib/toplists';
const f = (v: number) => v.toLocaleString('hu-HU', { maximumFractionDigits: 1 });
export default function LidReport({ data }: { data: LidReportData }) {
  return (
    <div className="lid-report">
      <div className="trend-kpis">
        <div>
          <span>Öntött fedelek</span>
          <strong>{f(data.castTotal)} db</strong>
          <small>A választott gépre / öntőkarra</small>
        </div>
        <div>
          <span>Fedelek utómunkája</span>
          <strong>{f(data.afterworkTotal)} műveleti db</strong>
          <small>Utómunka-1 · teljes üzem</small>
        </div>
        <div>
          <span>Fedélmegnevezések</span>
          <strong>{data.products.length}</strong>
          <small>Teljes lista, Top 10 korlátozás nélkül</small>
        </div>
      </div>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Fedelek havi gyártása és utómunkája</h3>
            <p>A két mennyiség külön mutató, nem adjuk össze.</p>
          </div>
        </div>
        {data.castTotal || data.afterworkTotal ? (
          <PinnedChart width={Math.max(650, data.monthly.length * 75)} height={300} axisWidth={70}>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart
                data={[...data.monthly].sort((a, b) => b.month.localeCompare(a.month))}
                margin={{ top: 15, right: 20, left: 10, bottom: 45 }}
                accessibilityLayer
              >
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" interval={0} angle={-35} textAnchor="end" height={65} tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} />
                <Tooltip formatter={(v, name) => [f(Number(v)), name]} />
                <Legend />
                <Bar dataKey="cast" name="Öntött fedél (db)" fill="#20976b" maxBarSize={28} isAnimationActive={false} />
                <Bar
                  dataKey="afterwork"
                  name="Utómunka (műveleti db)"
                  fill="#d48622"
                  maxBarSize={28}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </PinnedChart>
        ) : (
          <p>Erre az időszakra nincs rögzített fedélgyártás vagy fedél-utómunka.</p>
        )}
        <details>
          <summary>Pontos havi értékek</summary>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hónap</th>
                  <th className="num">Öntött fedél (db)</th>
                  <th className="num">Utómunka (műveleti db)</th>
                </tr>
              </thead>
              <tbody>
                {data.monthly.map(p => (
                  <tr key={p.month}>
                    <td>{p.month}</td>
                    <td className="num">{f(p.cast)}</td>
                    <td className="num">{f(p.afterwork)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h3>Fedéltípusok teljes kimutatása</h3>
            <p>Megnevezés szerint · a „fedéllel” és „fedél nélkül” jelölt komplett termékek nem fedéltételek.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fedél megnevezése</th>
                <th className="num">Öntött mennyiség (db)</th>
                <th className="num">Utómunka (műveleti db)</th>
              </tr>
            </thead>
            <tbody>
              {data.products.map(p => (
                <tr key={p.name}>
                  <td>
                    <strong>{p.name}</strong>
                  </td>
                  <td className="num">{f(p.cast)}</td>
                  <td className="num">{f(p.afterwork)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total-row">
                <td>Összesen</td>
                <td className="num">{f(data.castTotal)}</td>
                <td className="num">{f(data.afterworkTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
