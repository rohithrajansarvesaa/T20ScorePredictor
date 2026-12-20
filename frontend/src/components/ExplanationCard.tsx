import { Sparkles } from 'lucide-react'
import type { ShapFactor } from '../types'

interface Props {
  over: number
  innings: number
  predicted: number
  actual: number
  shapFactors: ShapFactor[]
  explanation: string | null
  loading: boolean
  onFetch: () => void
}

export default function ExplanationCard({
  over, innings, predicted, actual, shapFactors, explanation, loading, onFetch,
}: Props) {
  const maxImpact = Math.max(...shapFactors.map((s) => Math.abs(s.impact)), 1)

  return (
    <div
      className="rounded-xl border p-5 flex flex-col gap-4 animate-slide-up"
      style={{ background: 'var(--elevated)', borderColor: 'var(--line)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider" style={{ color: 'var(--faint)' }}>
            Innings {innings} · Over {over}
          </p>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-xl font-bold font-mono" style={{ color: 'var(--orange)' }}>
              {predicted}
            </span>
            <span className="text-xs" style={{ color: 'var(--dim)' }}>predicted</span>
            <span className="text-lg font-semibold font-mono" style={{ color: 'var(--blue)' }}>
              {actual}
            </span>
            <span className="text-xs" style={{ color: 'var(--dim)' }}>actual</span>
          </div>
        </div>
        <div
          className="text-xs font-mono px-2 py-1 rounded"
          style={{
            background: Math.abs(predicted - actual) < 15 ? 'rgba(6,214,160,0.12)' : 'rgba(244,63,94,0.12)',
            color: Math.abs(predicted - actual) < 15 ? 'var(--green)' : 'var(--red)',
          }}
        >
          {predicted > actual ? '+' : ''}{predicted - actual} runs
        </div>
      </div>

      {/* SHAP bars */}
      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Key factors</p>
        {shapFactors.map((s) => {
          const positive = s.impact >= 0
          const pct = (Math.abs(s.impact) / maxImpact) * 100
          return (
            <div key={s.feature} className="flex flex-col gap-0.5">
              <div className="flex justify-between items-center">
                <span className="text-xs" style={{ color: 'var(--dim)' }}>{s.feature}</span>
                <span
                  className="text-xs font-mono font-semibold"
                  style={{ color: positive ? 'var(--green)' : 'var(--red)' }}
                >
                  {s.impact > 0 ? '+' : ''}{s.impact}
                </span>
              </div>
              <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--card)' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${pct}%`,
                    background: positive ? 'var(--green)' : 'var(--red)',
                    opacity: 0.7,
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>

      {/* Explanation */}
      <div className="border-t pt-4" style={{ borderColor: 'var(--line)' }}>
        {explanation ? (
          <div className="flex gap-2 items-start">
            <Sparkles size={14} className="mt-0.5 flex-shrink-0" style={{ color: 'var(--purple)' }} />
            <p className="text-sm leading-relaxed" style={{ color: 'var(--text)' }}>
              {explanation}
            </p>
          </div>
        ) : (
          <button
            onClick={onFetch}
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all"
            style={{
              background: loading ? 'rgba(139,92,246,0.08)' : 'rgba(139,92,246,0.12)',
              color: 'var(--purple)',
              border: '1px solid rgba(139,92,246,0.2)',
            }}
          >
            {loading ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                Asking Ollama…
              </>
            ) : (
              <>
                <Sparkles size={14} />
                Explain with Ollama
              </>
            )}
          </button>
        )}
      </div>
    </div>
  )
}
