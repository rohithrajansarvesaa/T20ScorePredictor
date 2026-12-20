import { Activity, BarChart2, MapPin, TrendingUp } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import StatCard from '../components/StatCard'
import { api } from '../lib/api'
import type { AccuracyOverview, Meta } from '../types'

const TT = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg px-3 py-2 text-xs border shadow-xl"
      style={{ background: 'var(--elevated)', borderColor: 'var(--line)' }}>
      <p style={{ color: 'var(--dim)' }} className="mb-1">Over {label}</p>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex justify-between gap-3">
          <span style={{ color: p.color }}>{p.name}</span>
          <span className="font-mono font-semibold" style={{ color: p.color }}>{p.value?.toFixed(1)}</span>
        </div>
      ))}
    </div>
  )
}

export default function Overview() {
  const [meta, setMeta]   = useState<Meta | null>(null)
  const [data, setData]   = useState<AccuracyOverview | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.meta(), api.accuracyOverview()])
      .then(([m, d]) => { setMeta(m); setData(d) })
      .catch((e) => setError(e.message))
  }, [])

  if (error) {
    return (
      <div className="p-8">
        <div className="rounded-xl p-6 border text-sm" style={{ background: 'var(--card)', borderColor: 'rgba(244,63,94,0.3)', color: 'var(--red)' }}>
          ⚠ {error}
          <p className="mt-2 text-xs" style={{ color: 'var(--dim)' }}>
            Make sure the backend is running: <code className="font-mono">cd backend && uvicorn main:app --reload</code>
          </p>
        </div>
      </div>
    )
  }

  if (!meta || !data) {
    return (
      <div className="p-8 flex items-center gap-3" style={{ color: 'var(--dim)' }}>
        <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
        Loading…
      </div>
    )
  }

  // Build per-over chart data
  const overChartMap: Record<number, { over: number; inn1?: number; inn2?: number }> = {}
  for (const row of data.by_over) {
    if (!overChartMap[row.over]) overChartMap[row.over] = { over: row.over }
    if (row.innings === 1) overChartMap[row.over].inn1 = row.abs_error
    if (row.innings === 2) overChartMap[row.over].inn2 = row.abs_error
  }
  const overChart = Object.values(overChartMap).sort((a, b) => a.over - b.over)

  // Band colours
  const BAND_COLORS = ['var(--orange)', 'var(--blue)', 'var(--purple)']

  return (
    <div className="p-8 flex flex-col gap-8 animate-fade-in">
      {/* Title */}
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>Overview</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--dim)' }}>
          {meta.total_matches.toLocaleString()} matches · {meta.total_predictions.toLocaleString()} predictions · seasons {meta.seasons[0]}–{meta.seasons[meta.seasons.length - 1]}
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Matches"
          value={meta.total_matches.toLocaleString()}
          color="var(--text)"
          icon={<BarChart2 size={16} />}
        />
        <StatCard
          label="Innings 1 MAE"
          value={meta.model_stats?.inn1?.mae ?? '—'}
          sub="runs"
          color="var(--orange)"
          icon={<TrendingUp size={16} />}
        />
        <StatCard
          label="Innings 2 MAE"
          value={meta.model_stats?.inn2?.mae ?? '—'}
          sub="runs"
          color="var(--blue)"
          icon={<TrendingUp size={16} />}
        />
        <StatCard
          label="Venues Covered"
          value={meta.venues.length}
          color="var(--green)"
          icon={<MapPin size={16} />}
        />
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* MAE by over */}
        <div
          className="lg:col-span-3 rounded-xl border p-5"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
        >
          <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>
            Prediction Error by Over
          </p>
          <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
            Mean absolute error (runs) — lower is better
          </p>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={overChart} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.04)" />
              <XAxis dataKey="over" tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip content={<TT />} cursor={{ stroke: 'rgba(255,255,255,0.08)' }} />
              <Legend wrapperStyle={{ fontSize: 12, color: 'var(--dim)' }} />
              <Line type="monotone" dataKey="inn1" name="Innings 1" stroke="var(--orange)" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="inn2" name="Innings 2" stroke="var(--blue)"   strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Band comparison */}
        <div
          className="lg:col-span-2 rounded-xl border p-5"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
        >
          <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>
            Over Band Accuracy
          </p>
          <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
            Average MAE per phase
          </p>
          <div className="flex flex-col gap-4">
            {data.bands.map((b, i) => (
              <div key={b.band}>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-xs font-semibold" style={{ color: BAND_COLORS[i] }}>
                    {b.band}
                  </span>
                  <span className="text-xs" style={{ color: 'var(--faint)' }}>Overs {b.overs}</span>
                </div>
                {[
                  { label: 'Inn 1', value: b.mae_inn1, color: 'var(--orange)' },
                  { label: 'Inn 2', value: b.mae_inn2, color: 'var(--blue)' },
                ].map(({ label, value, color }) => (
                  <div key={label} className="flex items-center gap-2 mb-1">
                    <span className="text-xs w-10" style={{ color: 'var(--faint)' }}>{label}</span>
                    <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--elevated)' }}>
                      <div
                        className="h-full rounded-full"
                        style={{ width: `${Math.min(((value ?? 0) / 35) * 100, 100)}%`, background: color, opacity: 0.7 }}
                      />
                    </div>
                    <span className="text-xs font-mono w-8 text-right" style={{ color }}>
                      {value?.toFixed(1) ?? '—'}
                    </span>
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* Model RMSE note */}
          <div className="mt-5 pt-4 border-t flex gap-4" style={{ borderColor: 'var(--line)' }}>
            {['inn1', 'inn2'].map((k, i) => {
              const s = meta.model_stats?.[k as 'inn1' | 'inn2']
              return (
                <div key={k}>
                  <p className="text-xs" style={{ color: 'var(--faint)' }}>Inn {i + 1} RMSE</p>
                  <p className="text-lg font-bold font-mono" style={{ color: i === 0 ? 'var(--orange)' : 'var(--blue)' }}>
                    {s?.rmse ?? '—'}
                  </p>
                </div>
              )
            })}
            <div>
              <p className="text-xs" style={{ color: 'var(--faint)' }}>LLM</p>
              <p className="text-sm font-mono font-semibold" style={{ color: 'var(--purple)' }}>
                {meta.ollama_model}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Season accuracy */}
      <div
        className="rounded-xl border p-5"
        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
      >
        <p className="text-sm font-semibold mb-4" style={{ color: 'var(--text)' }}>
          Model Error by Season
        </p>
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data.by_season} margin={{ top: 4, right: 8, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="rgba(255,255,255,0.04)" />
            <XAxis dataKey="season" tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fill: 'var(--faint)', fontSize: 11 }} tickLine={false} axisLine={false} />
            <Tooltip content={<TT />} cursor={{ fill: 'rgba(255,255,255,0.03)' }} />
            <Bar dataKey="abs_error" name="MAE" radius={[3, 3, 0, 0]}>
              {data.by_season.map((_, i) => (
                <Cell key={i} fill={i >= data.by_season.length - 3 ? 'var(--orange)' : 'var(--elevated)'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <p className="text-xs mt-2" style={{ color: 'var(--faint)' }}>
          Highlighted bars = test seasons (2023–2025)
        </p>
      </div>
    </div>
  )
}
