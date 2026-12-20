import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import StatCard from '../components/StatCard'
import { api } from '../lib/api'
import type { VenueAccuracy, VenueSummary } from '../types'

const TT = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg px-3 py-2 text-xs border shadow-xl"
      style={{ background: 'var(--elevated)', borderColor: 'var(--line)' }}>
      <p style={{ color: 'var(--dim)' }} className="mb-1">Over {label}</p>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex justify-between gap-3">
          <span style={{ color: p.fill }}>{p.name}</span>
          <span className="font-mono font-semibold" style={{ color: p.fill }}>{p.value?.toFixed(1)}</span>
        </div>
      ))}
    </div>
  )
}

export default function VenueView() {
  const [venues, setVenues]           = useState<VenueSummary[]>([])
  const [selected, setSelected]       = useState<string>('')
  const [accuracy, setAccuracy]       = useState<VenueAccuracy | null>(null)
  const [loadingAcc, setLoadingAcc]   = useState(false)

  useEffect(() => {
    api.venues().then((v) => {
      setVenues(v)
      if (v.length) setSelected(v[0].venue)
    })
  }, [])

  useEffect(() => {
    if (!selected) return
    setLoadingAcc(true)
    setAccuracy(null)
    api.venueAccuracy(selected)
      .then(setAccuracy)
      .finally(() => setLoadingAcc(false))
  }, [selected])

  const summary = venues.find((v) => v.venue === selected)

  // Build chart data
  const chartData = accuracy
    ? Object.keys(accuracy.accuracy.innings1).map((ov) => ({
        over:  Number(ov),
        inn1:  accuracy.accuracy.innings1[Number(ov)] ?? null,
        inn2:  accuracy.accuracy.innings2?.[Number(ov)] ?? null,
      })).sort((a, b) => a.over - b.over)
    : []

  const selectBase = 'w-full rounded-lg px-3 py-2 text-sm border outline-none focus:ring-1 focus:ring-[var(--orange)]'
  const selectStyle = { background: 'var(--elevated)', borderColor: 'var(--line)', color: 'var(--text)' }

  return (
    <div className="p-8 flex flex-col gap-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>Venue Analysis</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--dim)' }}>
          Per-over prediction accuracy broken down by ground
        </p>
      </div>

      {/* Venue selector */}
      <div
        className="rounded-xl border p-5"
        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
      >
        <label className="block text-xs font-medium mb-2" style={{ color: 'var(--dim)' }}>
          Select venue ({venues.length} grounds)
        </label>
        <select
          className={selectBase}
          style={selectStyle}
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          {venues.map((v) => (
            <option key={v.venue} value={v.venue}>
              {v.venue}  ({v.match_count} matches)
            </option>
          ))}
        </select>
      </div>

      {/* Stats row */}
      {summary && (
        <div className="grid grid-cols-3 gap-4">
          <StatCard label="Matches" value={summary.match_count} color="var(--text)" />
          <StatCard label="Avg First Innings" value={summary.avg_score} sub="runs" color="var(--orange)" />
          <StatCard label="Model MAE" value={summary.mae} sub="runs" color={summary.mae < 15 ? 'var(--green)' : 'var(--orange)'} />
        </div>
      )}

      {/* MAE by over chart */}
      <div
        className="rounded-xl border p-5"
        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
      >
        <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>
          Prediction Error by Over
        </p>
        <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
          Mean absolute error at {selected}
        </p>

        {loadingAcc ? (
          <div className="h-48 flex items-center justify-center" style={{ color: 'var(--dim)' }}>
            <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mr-2" />
            Loading…
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 0, left: -12 }} barGap={2}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="over" tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false}
                label={{ value: 'Over', position: 'insideBottomRight', offset: -4, fill: 'var(--faint)', fontSize: 11 }} />
              <YAxis tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false}
                label={{ value: 'MAE (runs)', angle: -90, position: 'insideLeft', fill: 'var(--faint)', fontSize: 11 }} />
              <Tooltip content={<TT />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
              <Legend wrapperStyle={{ fontSize: 12, color: 'var(--dim)' }} />
              <Bar dataKey="inn1" name="Innings 1" fill="var(--orange)" opacity={0.8} radius={[3, 3, 0, 0]} />
              <Bar dataKey="inn2" name="Innings 2" fill="var(--blue)"   opacity={0.8} radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* All venues table */}
      <div
        className="rounded-xl border overflow-hidden"
        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
      >
        <div className="px-5 py-3 border-b" style={{ borderColor: 'var(--line)' }}>
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>All Venues</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: 'var(--elevated)' }}>
                {['Venue', 'Matches', 'Avg Score', 'Model MAE'].map((h) => (
                  <th key={h} className="px-4 py-2.5 text-left font-semibold" style={{ color: 'var(--faint)' }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {venues.map((v) => (
                <tr
                  key={v.venue}
                  onClick={() => setSelected(v.venue)}
                  className="cursor-pointer border-b transition-colors"
                  style={{
                    borderColor: 'var(--line)',
                    background: v.venue === selected ? 'rgba(255,107,53,0.06)' : 'transparent',
                  }}
                  onMouseEnter={(e) => { if (v.venue !== selected) (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.02)' }}
                  onMouseLeave={(e) => { if (v.venue !== selected) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                >
                  <td className="px-4 py-2.5 font-medium" style={{ color: v.venue === selected ? 'var(--orange)' : 'var(--text)' }}>
                    {v.venue}
                  </td>
                  <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--dim)' }}>{v.match_count}</td>
                  <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--dim)' }}>{v.avg_score}</td>
                  <td className="px-4 py-2.5">
                    <span
                      className="font-mono font-semibold"
                      style={{ color: v.mae < 12 ? 'var(--green)' : v.mae < 20 ? 'var(--orange)' : 'var(--red)' }}
                    >
                      {v.mae}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
