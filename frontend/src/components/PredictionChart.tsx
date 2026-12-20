import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { InningsOver } from '../types'

interface ChartPoint {
  over: number
  predicted: number
  actual: number
  scoreSoFar: number
}

interface Props {
  data: InningsOver[]
  selectedOver: number | null
  onOverClick: (over: number) => void
  teamColor?: string   // batting team's brand color
}

function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

export default function PredictionChart({ data, selectedOver, onOverClick, teamColor = '#ff6b35' }: Props) {
  const gradId   = `teamGrad_${teamColor.replace('#', '')}`
  const colorFill = hexToRgba(teamColor, 0.12)
  const colorDim  = hexToRgba(teamColor, 0.5)

  const TooltipBox = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null
    const predicted  = payload.find((p: any) => p.dataKey === 'predicted')?.value
    const actual     = payload.find((p: any) => p.dataKey === 'actual')?.value
    const scoreSoFar = payload.find((p: any) => p.dataKey === 'scoreSoFar')?.value
    return (
      <div
        className="rounded-lg px-3 py-2.5 text-xs shadow-xl border"
        style={{ background: 'var(--elevated)', borderColor: 'var(--line)' }}
      >
        <p className="font-semibold mb-2" style={{ color: 'var(--dim)' }}>Over {label}</p>
        <div className="flex flex-col gap-1">
          {scoreSoFar != null && (
            <div className="flex justify-between gap-4">
              <span style={{ color: 'var(--faint)' }}>Score so far</span>
              <span className="font-mono font-bold" style={{ color: 'var(--text)' }}>{scoreSoFar}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span style={{ color: teamColor }}>Predicted final</span>
            <span className="font-mono font-bold" style={{ color: teamColor }}>{predicted}</span>
          </div>
          <div className="flex justify-between gap-4">
            <span style={{ color: 'rgba(255,255,255,0.55)' }}>Actual final</span>
            <span className="font-mono font-bold" style={{ color: 'rgba(255,255,255,0.7)' }}>{actual}</span>
          </div>
          {predicted != null && actual != null && (
            <div className="flex justify-between gap-4 pt-1 mt-1 border-t" style={{ borderColor: 'var(--line)' }}>
              <span style={{ color: 'var(--dim)' }}>Error</span>
              <span
                className="font-mono font-bold"
                style={{ color: Math.abs(predicted - actual) < 15 ? 'var(--green)' : 'var(--red)' }}
              >
                {predicted > actual ? '+' : ''}{predicted - actual}
              </span>
            </div>
          )}
        </div>
      </div>
    )
  }

  const chartData: ChartPoint[] = data.map((d) => ({
    over:       d.over,
    predicted:  d.predicted_score,
    actual:     d.actual_score,
    scoreSoFar: d.runs_so_far,
  }))

  const allScores = chartData.flatMap((d) => [d.predicted, d.actual, d.scoreSoFar])
  const yMin = Math.floor((Math.min(...allScores) - 10) / 10) * 10
  const yMax = Math.ceil((Math.max(...allScores) + 10) / 10) * 10

  return (
    <div className="w-full" style={{ height: 300 }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart
          data={chartData}
          margin={{ top: 8, right: 16, bottom: 0, left: -8 }}
          onClick={(e) => { if (e?.activeLabel) onOverClick(Number(e.activeLabel)) }}
          style={{ cursor: 'pointer' }}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor={teamColor} stopOpacity={0.18} />
              <stop offset="100%" stopColor={teamColor} stopOpacity={0}    />
            </linearGradient>
          </defs>

          <CartesianGrid stroke="rgba(255,255,255,0.04)" />

          <XAxis
            dataKey="over"
            tick={{ fill: 'var(--faint)', fontSize: 11 }}
            axisLine={{ stroke: 'var(--line)' }}
            tickLine={false}
            label={{ value: 'Over', position: 'insideBottomRight', offset: -4, fill: 'var(--faint)', fontSize: 11 }}
          />
          <YAxis
            domain={[yMin, yMax]}
            tick={{ fill: 'var(--faint)', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip content={<TooltipBox />} cursor={{ stroke: 'rgba(255,255,255,0.1)', strokeWidth: 1 }} />

          {/* Phase markers */}
          <ReferenceLine x={6}  stroke="rgba(255,255,255,0.1)" strokeDasharray="4 3"
            label={{ value: 'PP',    position: 'top', fill: 'var(--faint)', fontSize: 10 }} />
          <ReferenceLine x={15} stroke="rgba(255,255,255,0.1)" strokeDasharray="4 3"
            label={{ value: 'Death', position: 'top', fill: 'var(--faint)', fontSize: 10 }} />

          {/* Selected over */}
          {selectedOver && (
            <ReferenceLine x={selectedOver} stroke="rgba(139,92,246,0.45)" strokeWidth={1.5} />
          )}

          {/* Score so far — filled area in team color */}
          <Area
            type="monotone"
            dataKey="scoreSoFar"
            fill={`url(#${gradId})`}
            stroke={colorDim}
            strokeWidth={1}
            dot={false}
            name="Score so far"
            legendType="none"
          />

          {/* Predicted final — team color, solid */}
          <Line
            type="monotone"
            dataKey="predicted"
            stroke={teamColor}
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, fill: teamColor, stroke: 'var(--bg)', strokeWidth: 2 }}
            name="Predicted final"
          />

          {/* Actual final — white/neutral dashed */}
          <Line
            type="monotone"
            dataKey="actual"
            stroke="rgba(255,255,255,0.45)"
            strokeWidth={2}
            strokeDasharray="5 3"
            dot={false}
            activeDot={{ r: 5, fill: 'rgba(255,255,255,0.7)', stroke: 'var(--bg)', strokeWidth: 2 }}
            name="Actual final"
          />

          <Legend
            wrapperStyle={{ fontSize: 12, color: 'var(--dim)', paddingTop: 8 }}
            iconType="plainline"
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  )
}
