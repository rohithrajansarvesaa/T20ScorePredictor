import type { AccuracyOverview, LivePredictResponse, Match, MatchDetail, Meta, ShapFactor, VenueAccuracy, VenueSummary } from '../types'

const BASE = '/api'   // proxied via vite to localhost:8000

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`)
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { detail?: string }).detail ?? `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    throw new Error((err as { detail?: string }).detail ?? `HTTP ${res.status}`)
  }
  return res.json() as Promise<T>
}

export const api = {
  meta: () => get<Meta>('/meta'),

  matches: (params?: { season?: number; team?: string; venue?: string }) => {
    const qs = new URLSearchParams()
    if (params?.season) qs.set('season', String(params.season))
    if (params?.team)   qs.set('team',   params.team)
    if (params?.venue)  qs.set('venue',  params.venue)
    const q = qs.toString()
    return get<Match[]>(`/matches${q ? `?${q}` : ''}`)
  },

  match: (id: number) => get<MatchDetail>(`/matches/${id}`),

  venues: () => get<VenueSummary[]>('/venues'),

  venueAccuracy: (venue: string) =>
    get<VenueAccuracy>(`/venues/${encodeURIComponent(venue)}/accuracy`),

  accuracyOverview: () => get<AccuracyOverview>('/accuracy/overview'),

  explain: (match_id: number, innings: number, over: number) =>
    post<{ explanation: string; cached: boolean }>('/explain', { match_id, innings, over }),

  predictLive: (body: {
    innings: number
    over: number
    venue: string
    runs_so_far: number
    wickets_fallen: number
    last5_runs: number
    toss_batting: number
    target?: number
    boundary_pct?: number
    dot_pct?: number
  }) => post<LivePredictResponse>('/predict/live', body),

  explainLive: (body: {
    innings: number
    over: number
    runs_so_far: number
    wickets_fallen: number
    crr: number
    predicted_score: number
    venue_avg: number
    shap_top3: ShapFactor[]
    target?: number
    runs_needed?: number
    balls_remaining?: number
  }) => post<{ explanation: string }>('/explain/live', body),
}
