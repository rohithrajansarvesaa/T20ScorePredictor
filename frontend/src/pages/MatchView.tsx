import { useEffect, useState } from 'react'
import ExplanationCard from '../components/ExplanationCard'
import PredictionChart from '../components/PredictionChart'
import { api } from '../lib/api'
import { teamColor } from '../lib/teamColors'
import type { InningsOver, Match, MatchDetail, ShapFactor } from '../types'


export default function MatchView() {
  const [seasons, setSeasons]             = useState<number[]>([])
  const [selectedSeason, setSelectedSeason] = useState<number | ''>('')
  const [matches, setMatches]             = useState<Match[]>([])
  const [selectedMatchId, setSelectedMatchId] = useState<number | ''>('')
  const [matchDetail, setMatchDetail]     = useState<MatchDetail | null>(null)
  const [innings, setInnings]             = useState<1 | 2>(1)
  const [selectedOver, setSelectedOver]   = useState<number | null>(null)
  const [explanation, setExplanation]     = useState<string | null>(null)
  const [expLoading, setExpLoading]       = useState(false)
  const [loadingMatches, setLoadingMatches] = useState(false)

  // Load seasons on mount
  useEffect(() => {
    api.meta().then((m) => {
      setSeasons(m.seasons)
      if (m.seasons.length) setSelectedSeason(m.seasons[m.seasons.length - 1])
    })
  }, [])

  // Load matches for season
  useEffect(() => {
    if (!selectedSeason) return
    setLoadingMatches(true)
    setSelectedMatchId('')
    setMatchDetail(null)
    api.matches({ season: selectedSeason as number })
      .then(setMatches)
      .finally(() => setLoadingMatches(false))
  }, [selectedSeason])

  // Load match detail
  useEffect(() => {
    if (!selectedMatchId) return
    setMatchDetail(null)
    setSelectedOver(null)
    setExplanation(null)
    api.match(selectedMatchId as number).then((d) => {
      setMatchDetail(d)
      setInnings(d.innings1.length ? 1 : 2)
    })
  }, [selectedMatchId])

  // Clear explanation when over changes
  useEffect(() => {
    setExplanation(null)
  }, [selectedOver, innings])

  const innData: InningsOver[] = matchDetail
    ? (innings === 1 ? matchDetail.innings1 : matchDetail.innings2)
    : []

  const selectedOverData = innData.find((d) => d.over === selectedOver) ?? null

  const shapFactors: ShapFactor[] = selectedOverData
    ? JSON.parse(selectedOverData.shap_top3 || '[]')
    : []

  async function fetchExplanation() {
    if (!selectedOverData || !matchDetail) return
    setExpLoading(true)
    try {
      const res = await api.explain(matchDetail.match_id, innings, selectedOverData.over)
      setExplanation(res.explanation)
    } finally {
      setExpLoading(false)
    }
  }

  const selectBase =
    'w-full rounded-lg px-3 py-2 text-sm border outline-none focus:ring-1 focus:ring-[var(--orange)] transition-colors'
  const selectStyle = {
    background: 'var(--elevated)',
    borderColor: 'var(--line)',
    color: 'var(--text)',
  }

  return (
    <div className="p-8 flex flex-col gap-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>Match Explorer</h1>
        <p className="text-sm mt-1" style={{ color: 'var(--dim)' }}>
          Watch how predicted final score evolves over by over
        </p>
      </div>

      {/* Selectors */}
      <div
        className="rounded-xl border p-5"
        style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
      >
        <div className="flex gap-4 flex-wrap">
          <div className="flex flex-col gap-1.5 min-w-32">
            <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Season</label>
            <select
              className={selectBase}
              style={selectStyle}
              value={selectedSeason}
              onChange={(e) => setSelectedSeason(Number(e.target.value))}
            >
              {seasons.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1.5 flex-1 min-w-64">
            <label className="text-xs font-medium" style={{ color: 'var(--dim)' }}>Match</label>
            <select
              className={selectBase}
              style={selectStyle}
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(Number(e.target.value))}
              disabled={loadingMatches || !matches.length}
            >
              <option value="">{loadingMatches ? 'Loading…' : '— select match —'}</option>
              {matches.map((m) => (
                <option key={m.match_id} value={m.match_id}>
                  {m.team1} vs {m.team2}  ·  {m.venue}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {!matchDetail && (
        <div
          className="rounded-xl border p-10 text-center text-sm"
          style={{ background: 'var(--card)', borderColor: 'var(--line)', color: 'var(--faint)' }}
        >
          Select a match above to view predictions
        </div>
      )}

      {matchDetail && (
        <>
          {/* Match header */}
          <div
            className="rounded-xl border p-5 flex flex-wrap items-center gap-4"
            style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
          >
            <div className="flex-1">
              <p className="text-xs" style={{ color: 'var(--faint)' }}>Season {matchDetail.season}</p>
              <h2 className="text-lg font-bold mt-0.5" style={{ color: 'var(--text)' }}>
                <span style={{ color: teamColor(matchDetail.team1) }}>{matchDetail.team1}</span>
                <span className="mx-2 font-normal" style={{ color: 'var(--faint)' }}>vs</span>
                <span style={{ color: teamColor(matchDetail.team2) }}>{matchDetail.team2}</span>
              </h2>
              <p className="text-sm mt-0.5" style={{ color: 'var(--dim)' }}>{matchDetail.venue}</p>
            </div>
            {/* Final scores */}
            {[
              { label: matchDetail.team1, data: matchDetail.innings1 },
              { label: matchDetail.team2, data: matchDetail.innings2 },
            ].map(({ label, data: d }, i) => {
              if (!d.length) return null
              const last = d[d.length - 1]
              return (
                <div key={i} className="text-right">
                  <p className="text-xs" style={{ color: 'var(--faint)' }}>{label}</p>
                  <p className="text-xl font-bold font-mono" style={{ color: teamColor(label) }}>
                    {last.actual_score}
                  </p>
                  <p className="text-xs" style={{ color: 'var(--dim)' }}>
                    {last.wickets_fallen} wkts · {last.over} ov
                  </p>
                </div>
              )
            })}
          </div>

          {/* Innings tabs */}
          <div className="flex gap-1 p-1 rounded-lg w-fit" style={{ background: 'var(--card)' }}>
            {([1, 2] as const).map((inn) => (
              <button
                key={inn}
                onClick={() => { setInnings(inn); setSelectedOver(null) }}
                className="px-4 py-1.5 rounded-md text-sm font-medium transition-all"
                style={
                  innings === inn
                    ? { background: teamColor(inn === 1 ? (matchDetail?.team1 ?? '') : (matchDetail?.team2 ?? '')), color: '#fff' }
                    : { background: 'transparent', color: 'var(--dim)' }
                }
              >
                Innings {inn}
              </button>
            ))}
          </div>

          {/* Chart + explanation */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div
              className="lg:col-span-2 rounded-xl border p-5"
              style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
            >
              <p className="text-sm font-semibold mb-1" style={{ color: 'var(--text)' }}>
                Prediction Evolution
              </p>
              <p className="text-xs mb-4" style={{ color: 'var(--dim)' }}>
                Click any over to see breakdown · Team color = predicted · White dashed = actual
              </p>
              <PredictionChart
                data={innData}
                selectedOver={selectedOver}
                onOverClick={setSelectedOver}
                teamColor={teamColor(innings === 1 ? (matchDetail?.team1 ?? '') : (matchDetail?.team2 ?? ''))}
              />
            </div>

            <div>
              {selectedOverData ? (
                <ExplanationCard
                  over={selectedOverData.over}
                  innings={innings}
                  predicted={selectedOverData.predicted_score}
                  actual={selectedOverData.actual_score}
                  shapFactors={shapFactors}
                  explanation={explanation}
                  loading={expLoading}
                  onFetch={fetchExplanation}
                />
              ) : (
                <div
                  className="rounded-xl border p-5 h-full flex items-center justify-center text-sm text-center"
                  style={{ background: 'var(--elevated)', borderColor: 'var(--line)', color: 'var(--faint)' }}
                >
                  Click an over on the chart to see the SHAP breakdown and AI explanation
                </div>
              )}
            </div>
          </div>

          {/* Over-by-over table */}
          <div
            className="rounded-xl border overflow-hidden"
            style={{ background: 'var(--card)', borderColor: 'var(--line)' }}
          >
            <div className="px-5 py-3 border-b" style={{ borderColor: 'var(--line)' }}>
              <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Over-by-over breakdown
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr style={{ background: 'var(--elevated)' }}>
                    {['Over', 'Score', 'Wkts', 'CRR', 'Last 5', 'Predicted', 'Actual', 'Error'].map((h) => (
                      <th key={h} className="px-4 py-2.5 text-left font-semibold" style={{ color: 'var(--faint)' }}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {innData.map((row) => {
                    const err = row.predicted_score - row.actual_score
                    const isSelected = row.over === selectedOver
                    return (
                      <tr
                        key={row.over}
                        onClick={() => setSelectedOver(row.over === selectedOver ? null : row.over)}
                        className="cursor-pointer border-b transition-colors"
                        style={{
                          borderColor: 'var(--line)',
                          background: isSelected ? 'rgba(139,92,246,0.08)' : 'transparent',
                        }}
                        onMouseEnter={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.02)' }}
                        onMouseLeave={(e) => { if (!isSelected) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                      >
                        <td className="px-4 py-2.5 font-mono font-semibold" style={{ color: isSelected ? 'var(--purple)' : 'var(--dim)' }}>
                          {row.over}
                        </td>
                        <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--text)' }}>
                          {row.runs_so_far}
                        </td>
                        <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--dim)' }}>
                          {row.wickets_fallen}
                        </td>
                        <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--dim)' }}>
                          {row.crr.toFixed(1)}
                        </td>
                        <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--dim)' }}>
                          {row.last5_runs}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-bold" style={{ color: 'var(--orange)' }}>
                          {row.predicted_score}
                        </td>
                        <td className="px-4 py-2.5 font-mono" style={{ color: 'var(--blue)' }}>
                          {row.actual_score}
                        </td>
                        <td className="px-4 py-2.5 font-mono font-semibold"
                          style={{ color: Math.abs(err) < 10 ? 'var(--green)' : Math.abs(err) < 20 ? 'var(--dim)' : 'var(--red)' }}>
                          {err > 0 ? '+' : ''}{err}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
