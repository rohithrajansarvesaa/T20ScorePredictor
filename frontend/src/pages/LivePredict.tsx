import { Sparkles, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import type { LivePredictResponse, Meta, ShapFactor } from '../types'

const inputCls =
  'w-full rounded-lg px-3 py-2 text-sm border outline-none focus:ring-1 focus:ring-[var(--orange)] transition-colors'
const inputStyle = {
  background: 'var(--elevated)',
  borderColor: 'var(--line)',
  color: 'var(--text)',
}

function ShapBars({ factors }: { factors: ShapFactor[] }) {
  const maxImpact = Math.max(...factors.map((s) => Math.abs(s.impact)), 1)
  return (
    <div className="flex flex-col gap-3">
      {factors.map((s) => {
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
                style={{ width: `${pct}%`, background: positive ? 'var(--green)' : 'var(--red)', opacity: 0.7 }}
              />
            </div>
          </div>
        )
      })}
    </div>
  )
}

export default function LivePredict() {
  const [meta, setMeta]               = useState<Meta | null>(null)
  const [innings, setInnings]         = useState<1 | 2>(1)
  const [venue, setVenue]             = useState('')
  const [over, setOver]               = useState(10)
  const [runs, setRuns]               = useState(80)
  const [wickets, setWickets]         = useState(2)
  const [last5, setLast5]             = useState(40)
  const [toss, setToss]               = useState(1)
  const [target, setTarget]           = useState(160)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [boundaryPct, setBoundaryPct] = useState<number | null>(null)
  const [dotPct, setDotPct]           = useState<number | null>(null)

  const [loading, setLoading]         = useState(false)
  const [result, setResult]           = useState<LivePredictResponse | null>(null)
  const [expLoading, setExpLoading]   = useState(false)
  const [explanation, setExplanation] = useState<string | null>(null)

  useEffect(() => {
    api.meta().then((m) => {
      setMeta(m)
      if (m.venues.length) setVenue(m.venues[0])
    })
  }, [])

  function reset() {
    setResult(null)
    setExplanation(null)
  }

  async function handlePredict() {
    setLoading(true)
    setResult(null)
    setExplanation(null)
    try {
      const res = await api.predictLive({
        innings,
        over,
        venue,
        runs_so_far:    runs,
        wickets_fallen: wickets,
        last5_runs:     last5,
        toss_batting:   toss,
        ...(innings === 2 ? { target } : {}),
        ...(boundaryPct !== null ? { boundary_pct: boundaryPct } : {}),
        ...(dotPct !== null      ? { dot_pct: dotPct }           : {}),
      })
      setResult(res)
    } catch (err: unknown) {
      alert((err as Error).message ?? 'Prediction failed')
    } finally {
      setLoading(false)
    }
  }

  async function handleExplain() {
    if (!result) return
    setExpLoading(true)
    try {
      const runsNeeded     = Math.max(0, target - runs)
      const ballsRemaining = (20 - over) * 6
      const res = await api.explainLive({
        innings,
        over,
        runs_so_far:     runs,
        wickets_fallen:  wickets,
        crr:             result.crr,
        predicted_score: result.predicted_score,
        venue_avg:       result.venue_avg,
        shap_top3:       result.shap_top3,
        ...(innings === 2
          ? { target, runs_needed: runsNeeded, balls_remaining: ballsRemaining }
          : {}),
      })
      setExplanation(res.explanation)
    } finally {
      setExpLoading(false)
    }
  }

  const oversLeft    = Math.max(20 - over, 0)
  const runsNeeded   = Math.max(0, target - runs)
  const rrr          = oversLeft > 0 ? runsNeeded / oversLeft : 0

  return (
    <div className="p-8 flex flex-col gap-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>Live Prediction</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--dim)' }}>
          Enter current match state for an instant score prediction
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
        {/* ── Input form ── */}
        <div
          className="lg:col-span-2 rounded-xl border p-5 flex flex-col gap-4"
          style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
        >
          {/* Innings toggle */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Innings</label>
            <div className="flex gap-1 p-1 rounded-lg" style={{ background: 'var(--elevated)' }}>
              {([1, 2] as const).map((i) => (
                <button
                  key={i}
                  onClick={() => { setInnings(i); reset() }}
                  className="flex-1 py-1.5 rounded-md text-sm font-medium transition-all"
                  style={
                    innings === i
                      ? { background: 'var(--orange)', color: '#fff' }
                      : { background: 'transparent', color: 'var(--dim)' }
                  }
                >
                  Innings {i}
                </button>
              ))}
            </div>
          </div>

          {/* Venue */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Venue</label>
            <select
              className={inputCls}
              style={inputStyle}
              value={venue}
              onChange={(e) => { setVenue(e.target.value); reset() }}
            >
              {(meta?.venues ?? []).map((v) => (
                <option key={v} value={v}>{v}</option>
              ))}
            </select>
          </div>

          {/* Over slider */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Over completed</label>
              <span className="text-sm font-mono font-bold" style={{ color: 'var(--orange)' }}>
                {over} / 20
              </span>
            </div>
            <input
              type="range" min={1} max={20} value={over}
              className="w-full"
              style={{ accentColor: 'var(--orange)' }}
              onChange={(e) => { setOver(Number(e.target.value)); reset() }}
            />
            <div className="flex justify-between text-xs" style={{ color: 'var(--faint)' }}>
              <span>PP (1–6)</span>
              <span>Middle (7–15)</span>
              <span>Death (16–20)</span>
            </div>
          </div>

          {/* Runs + Wickets */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Runs scored</label>
              <input
                type="number" min={0} max={400} value={runs}
                className={inputCls}
                style={inputStyle}
                onChange={(e) => { setRuns(Number(e.target.value)); reset() }}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Wickets</label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { setWickets(Math.max(0, wickets - 1)); reset() }}
                  className="w-8 h-8 rounded-lg text-base font-bold transition-colors flex items-center justify-center"
                  style={{ background: 'var(--elevated)', color: 'var(--dim)', border: '1px solid var(--line)' }}
                >−</button>
                <span className="flex-1 text-center text-sm font-mono font-bold" style={{ color: 'var(--text)' }}>
                  {wickets}
                </span>
                <button
                  onClick={() => { setWickets(Math.min(10, wickets + 1)); reset() }}
                  className="w-8 h-8 rounded-lg text-base font-bold transition-colors flex items-center justify-center"
                  style={{ background: 'var(--elevated)', color: 'var(--dim)', border: '1px solid var(--line)' }}
                >+</button>
              </div>
            </div>
          </div>

          {/* Last 5 overs */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Runs in last 5 overs</label>
            <input
              type="number" min={0} max={150} value={last5}
              className={inputCls}
              style={inputStyle}
              onChange={(e) => { setLast5(Number(e.target.value)); reset() }}
            />
          </div>

          {/* Toss toggle */}
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Batting team won toss</label>
            <button
              onClick={() => { setToss(toss === 1 ? 0 : 1); reset() }}
              className="relative w-10 h-5 rounded-full transition-colors duration-200"
              style={{ background: toss ? 'var(--green)' : 'var(--elevated)', border: '1px solid var(--line)' }}
            >
              <span
                className="absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200"
                style={{ transform: toss ? 'translateX(1.25rem)' : 'translateX(0.125rem)' }}
              />
            </button>
          </div>

          {/* Inn2 target */}
          {innings === 2 && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Target</label>
              <input
                type="number" min={1} max={400} value={target}
                className={inputCls}
                style={inputStyle}
                onChange={(e) => { setTarget(Number(e.target.value)); reset() }}
              />
              {target > runs && (
                <p className="text-xs" style={{ color: 'var(--faint)' }}>
                  Need {runsNeeded} from {oversLeft * 6} balls · RRR {rrr.toFixed(1)}/ov
                </p>
              )}
            </div>
          )}

          {/* Advanced */}
          <div>
            <button
              onClick={() => setShowAdvanced(!showAdvanced)}
              className="text-xs transition-colors"
              style={{ color: 'var(--faint)' }}
            >
              {showAdvanced ? '▴' : '▾'} Advanced: boundary & dot ball %
            </button>
            {showAdvanced && (
              <div className="mt-3 flex flex-col gap-3 p-3 rounded-lg" style={{ background: 'var(--elevated)' }}>
                <p className="text-xs" style={{ color: 'var(--faint)' }}>
                  Leave blank to use historical per-over averages
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-xs" style={{ color: 'var(--dim)' }}>Boundary %</label>
                    <input
                      type="number" min={0} max={100} step={1}
                      placeholder="e.g. 25"
                      className={inputCls}
                      style={inputStyle}
                      value={boundaryPct !== null ? Math.round(boundaryPct * 100) : ''}
                      onChange={(e) => {
                        setBoundaryPct(e.target.value === '' ? null : Number(e.target.value) / 100)
                        reset()
                      }}
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs" style={{ color: 'var(--dim)' }}>Dot ball %</label>
                    <input
                      type="number" min={0} max={100} step={1}
                      placeholder="e.g. 30"
                      className={inputCls}
                      style={inputStyle}
                      value={dotPct !== null ? Math.round(dotPct * 100) : ''}
                      onChange={(e) => {
                        setDotPct(e.target.value === '' ? null : Number(e.target.value) / 100)
                        reset()
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Predict button */}
          <button
            onClick={handlePredict}
            disabled={loading || !venue}
            className="flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition-all mt-1"
            style={{
              background: loading || !venue ? 'rgba(255,107,53,0.35)' : 'var(--orange)',
              color: '#fff',
              cursor: loading || !venue ? 'not-allowed' : 'pointer',
            }}
          >
            {loading ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Predicting…
              </>
            ) : (
              <>
                <Zap size={15} />
                Predict Now
              </>
            )}
          </button>
        </div>

        {/* ── Result panel ── */}
        <div className="lg:col-span-3 flex flex-col gap-4">
          {!result && !loading && (
            <div
              className="rounded-xl border p-16 text-center flex flex-col items-center justify-center gap-3"
              style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
            >
              <Zap size={36} style={{ color: 'var(--faint)' }} />
              <p className="text-sm" style={{ color: 'var(--faint)' }}>
                Fill in the match state and click Predict Now
              </p>
            </div>
          )}

          {result && (
            <>
              {/* Big predicted score */}
              <div
                className="rounded-xl border p-6 text-center animate-fade-in"
                style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
              >
                <p
                  className="text-xs font-medium uppercase tracking-widest mb-3"
                  style={{ color: 'var(--faint)' }}
                >
                  Innings {innings} · Over {over}/20 · {venue.split(',')[0].trim()}
                </p>
                <div className="text-7xl font-bold font-mono" style={{ color: 'var(--orange)' }}>
                  {result.predicted_score}
                </div>
                <p className="text-sm mt-1" style={{ color: 'var(--dim)' }}>
                  Predicted Final Score
                </p>

                <div
                  className="flex items-center justify-center gap-8 mt-5 pt-5 border-t"
                  style={{ borderColor: 'var(--line)' }}
                >
                  <div className="text-center">
                    <p className="text-xs mb-0.5" style={{ color: 'var(--faint)' }}>Current RR</p>
                    <p className="text-xl font-mono font-bold" style={{ color: 'var(--blue)' }}>
                      {result.crr.toFixed(2)}
                    </p>
                  </div>
                  <div className="text-center">
                    <p className="text-xs mb-0.5" style={{ color: 'var(--faint)' }}>Venue Avg</p>
                    <p className="text-xl font-mono font-bold" style={{ color: 'var(--dim)' }}>
                      {result.venue_avg}
                    </p>
                  </div>
                  {innings === 2 && oversLeft > 0 && (
                    <div className="text-center">
                      <p className="text-xs mb-0.5" style={{ color: 'var(--faint)' }}>Req. RR</p>
                      <p
                        className="text-xl font-mono font-bold"
                        style={{ color: rrr > result.crr ? 'var(--red)' : 'var(--green)' }}
                      >
                        {rrr.toFixed(2)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* SHAP + Ollama */}
              <div
                className="rounded-xl border p-5 flex flex-col gap-4 animate-fade-in"
                style={{ background: 'var(--elevated)', borderColor: 'var(--line)' }}
              >
                <div>
                  <p
                    className="text-xs font-medium uppercase tracking-wider mb-3"
                    style={{ color: 'var(--faint)' }}
                  >
                    Key factors driving this prediction
                  </p>
                  <ShapBars factors={result.shap_top3} />
                </div>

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
                      onClick={handleExplain}
                      disabled={expLoading}
                      className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-sm font-medium transition-all"
                      style={{
                        background: expLoading ? 'rgba(139,92,246,0.08)' : 'rgba(139,92,246,0.12)',
                        color: 'var(--purple)',
                        border: '1px solid rgba(139,92,246,0.2)',
                      }}
                    >
                      {expLoading ? (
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

              {result.model_over !== over && (
                <p className="text-xs text-center" style={{ color: 'var(--faint)' }}>
                  Using over-{result.model_over} model (nearest available for over {over})
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
