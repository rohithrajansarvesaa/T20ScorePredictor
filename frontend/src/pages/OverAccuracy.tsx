import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '../lib/api'
import type { AccuracyOverview } from '../types'

const TT = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg px-3 py-2 text-xs border shadow-xl"
      style={{ background: 'var(--elevated)', borderColor: 'var(--line)' }}>
      <p style={{ color: 'var(--dim)' }} className="mb-1">{label}</p>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex justify-between gap-3">
          <span style={{ color: p.color ?? p.fill }}>{p.name}</span>
          <span className="font-mono font-semibold" style={{ color: p.color ?? p.fill }}>
            {p.value?.toFixed(1)}
          </span>
        </div>
      ))}
    </div>
  )
}

const BAND_COLORS = ['var(--green)', 'var(--blue)', 'var(--orange)']

export default function OverAccuracy() {
  const [data, setData]   = useState<AccuracyOverview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.accuracyOverview()
      .then(setData)
      .catch((e) => setError(e.message))
  }, [])

  if (error) {
    return (
      <div className="p-8">
        <div className="rounded-xl p-5 border text-sm" style={{ background: 'var(--card)', borderColor: 'rgba(244,63,94,0.3)', color: 'var(--red)' }}>
          ⚠ {error}
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="p-8 flex items-center gap-3" style={{ color: 'var(--dim)' }}>
        <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
        Loading…
      </div>
    )
  }

  // Per-over chart
  const overMap: Record<number, { over: number; inn1?: number; inn2?: number }> = {}
  for (const row of data.by_over) {
    if (!overMap[row.over]) overMap[row.over] = { over: row.over }
    if (row.innings === 1) overMap[row.over].inn1 = row.abs_error
    if (row.innings === 2) overMap[row.over].inn2 = row.abs_error
  }
  const overChart = Object.values(overMap).sort((a, b) => a.over - b.over)

  // Band grouped bar
  const bandChart = data.bands.map((b) => ({
    name:      b.band,
    'Innings 1': b.mae_inn1 ?? 0,
    'Innings 2': b.mae_inn2 ?? 0,
  }))

  return (
    <div className="p-8 flex flex-col gap-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>Over Accuracy</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--dim)' }}>
          Model confidence across powerplay, middle overs and death
        </p>
      </div>

      {/* Band cards */}
      <div className="grid grid-cols-3 gap-4">
        {data.bands.map((b) => (
          <div
            key={b.band}
            className="rounded-xl border p-5 flex flex-col gap-3"
            style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--faint)' }}>
                  {b.band}
                </p>
                <p className="text-xs mt-0.5" style={{ color: 'var(--faint)' }}>Overs {b.overs}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Inn 1', value: b.mae_inn1, color: 'var(--orange)' },
                { label: 'Inn 2', value: b.mae_inn2, color: 'var(--blue)' },
              ].map(({ label, value, color }) => (
                <div key={label}>
                  <p className="text-xs" style={{ color: 'var(--faint)' }}>{label} MAE</p>
                  <p className="text-xl font-bold font-mono" style={{ color }}>
                    {value?.toFixed(1) ?? '—'}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Per-over line */}
        <div
          className="lg:col-span-3 rounded-xl border p-5"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
        >
          <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>MAE per Over</p>
          <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
            Early overs are harder to predict — error drops as the match progresses
          </p>
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={overChart} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="over" tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip content={<TT />} cursor={{ stroke: 'rgba(255,255,255,0.08)' }} />
              <Legend wrapperStyle={{ fontSize: 12, color: 'var(--dim)' }} />
              {/* Shade phases */}
              <Line type="monotone" dataKey="inn1" name="Innings 1" stroke="var(--orange)" strokeWidth={2.5} dot={false} />
              <Line type="monotone" dataKey="inn2" name="Innings 2" stroke="var(--blue)"   strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Band grouped bar */}
        <div
          className="lg:col-span-2 rounded-xl border p-5"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
        >
          <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>Band Comparison</p>
          <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
            Inn1 vs Inn2 per phase
          </p>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bandChart} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="name" tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip content={<TT />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Legend wrapperStyle={{ fontSize: 12, color: 'var(--dim)' }} />
              <Bar dataKey="Innings 1" fill="var(--orange)" opacity={0.85} radius={[4, 4, 0, 0]} />
              <Bar dataKey="Innings 2" fill="var(--blue)"   opacity={0.85} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Detailed table */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
      >
        <div className="px-5 py-3 border-b" style={{ borderColor: 'var(--line)' }}>
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>Per-over detail</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: 'var(--elevated)' }}>
                {['Over', 'Phase', 'Inn 1 MAE', 'Inn 2 MAE', 'Avg'].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left font-semibold" style={{ color: 'var(--faint)' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {overChart.map((row) => {
                const phase = row.over <= 6 ? 'Powerplay' : row.over <= 15 ? 'Middle' : 'Death'
                const phaseIdx = ['Powerplay', 'Middle', 'Death'].indexOf(phase)
                const avg = ((row.inn1 ?? 0) + (row.inn2 ?? 0)) / 2
                return (
                  <tr key={row.over} className="border-b" style={{ borderColor: 'var(--line)' }}>
                    <td className="px-4 py-2 font-mono font-semibold" style={{ color: 'var(--text)' }}>
                      {row.over}
                    </td>
                    <td className="px-4 py-2">
                      <span
                        className="text-xs px-2 py-0.5 rounded-full"
                        style={{
                          background: `${BAND_COLORS[phaseIdx]}18`,
                          color: BAND_COLORS[phaseIdx],
                        }}
                      >
                        {phase}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-mono" style={{ color: 'var(--orange)' }}>
                      {row.inn1?.toFixed(1) ?? '—'}
                    </td>
                    <td className="px-4 py-2 font-mono" style={{ color: 'var(--blue)' }}>
                      {row.inn2?.toFixed(1) ?? '—'}
                    </td>
                    <td className="px-4 py-2 font-mono font-semibold"
                      style={{ color: avg < 12 ? 'var(--green)' : avg < 20 ? 'var(--dim)' : 'var(--red)' }}>
                      {avg.toFixed(1)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
